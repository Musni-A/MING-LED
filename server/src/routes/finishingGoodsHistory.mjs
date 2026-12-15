import { Router } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { FinishingGoodsHistory } from "../mongoose/schema/finishingGoodsHistory.mjs";
import { LightWatts } from "../mongoose/schema/lightWatts.mjs";
import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";
import { combineMovements, deletedHistory, groupedHistory, movementGroup, MovementError } from "../util/finishedGoodsHistory.mjs";
import { prepareReversal } from "../util/finishedGoodsReversal.mjs";
import { movementDay, parseMovementDate } from "../util/movementDate.mjs";

const router = Router();
const stockAccess = [isAuthenticated, requireRoles("Admin", "Finishing-goods-SK")];

const adminAccess = [isAuthenticated, requireRoles("Admin")];

function parseMovement(req) {
    const singleId = req.params.productId;
    const rows = singleId ? [req.body] : req.body;
    if (!Array.isArray(rows) || !rows.length || !["restock", "sale"].includes(rows[0]?.type)) {
        throw new MovementError(400, "Choose a sale or restock and at least one product.");
    }
    const { type, invoiceNumber = "", distributor = "", reason = "" } = rows[0];
    const today = movementDay();
    let businessDay;
    if (typeof reason !== "string" || reason.trim().length > 250) {
        throw new MovementError(400, "Enter a reason of up to 250 characters.");
    }
    if (type === "sale" && [invoiceNumber, distributor].some(
        (value) => typeof value !== "string" || !value.trim() || value.trim().length > 100
    )) {
        throw new MovementError(400, "Enter the invoice number and select a distributor.");
    }

    const items = new Map();
    for (const row of rows) {
        const id = singleId ?? row?.productId ?? row?._id;
        if (typeof id !== "string" || !isObjectIdOrHexString(id) || row?.type !== type || items.has(id.toLowerCase())) {
            throw new MovementError(400, "Select each product once and use one movement type.");
        }
        const { date, error } = parseMovementDate(row.date, today);
        if (error) throw new MovementError(400, error);
        businessDay ??= date;
        if (date !== businessDay) {
            throw new MovementError(400, "Use one movement date for all products in the batch.");
        }
        if (type === "sale" && (row.invoiceNumber !== invoiceNumber || row.distributor !== distributor)) {
            throw new MovementError(400, "Use one invoice and distributor for the sale.");
        }
        if (!Number.isSafeInteger(row.quantity) || row.quantity < 1) {
            throw new MovementError(400, "Enter a positive whole number of units.");
        }
        const price = singleId ? row.price : undefined;
        if (price !== undefined) {
            if (req.user.jobRole !== "Admin") throw new MovementError(403, "Only admins can change prices.");
            if (!Number.isFinite(price) || price < 0) throw new MovementError(400, "Enter a valid unit price.");
        }
        items.set(id.toLowerCase(), {
            quantity: row.quantity, price,
            expectedQuantity: row.expectedQuantity, expectedPrice: row.expectedPrice,
        });
    }
    return {
        items,
        group: movementGroup({ arithType: type, invoiceNumber, distributor, businessDay }),
        reason: reason.trim(),
    };
}

// Concurrent first saves can race on the unique index. Concurrent additions to an
// existing group use Mongoose's version check. Re-read the winner before merging.
async function retryHistoryConflict(write) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await write();
        } catch (error) {
            const conflict = error.name === "VersionError" ||
                (error.code === 11000 && error.keyPattern?.businessDay);
            if (!conflict || attempt >= 3) throw error;
        }
    }
}

async function saveHistory(group, movement, session) {
    const existing = await FinishingGoodsHistory.findOne(group).session(session);
    const history = existing ?? new FinishingGoodsHistory({ ...group, date: group.businessDay });
    history.set(combineMovements([history.toObject(), movement]));
    return history.save({ session });
}

async function applyMovement({ items, group, reason, writeReversal }, session) {
    const products = await LightWatts.find({ _id: { $in: [...items.keys()] } })
        .select("watts typeName price quantity").session(session).lean();
    if (products.length !== items.size || products.some((product) => product.watts === "All watts")) {
        throw new MovementError(404, "A selected product is unavailable. Refresh the inventory.");
    }

    // Validate every line before writing. Never replace a product with a client-supplied copy.
    const changes = products.map(({ _id, watts, typeName, price, quantity }) => {
        const item = items.get(_id.toString());
        if ((item.expectedQuantity !== undefined && item.expectedQuantity !== quantity) ||
            (item.expectedPrice !== undefined && item.expectedPrice !== price)) {
            throw new MovementError(409, `Stock or price changed for ${watts} ${typeName}. Review the new values and try again.`);
        }
        const after = quantity + (group.arithType === "sale" ? -item.quantity : item.quantity);
        if (after < 0) {
            throw new MovementError(409, `Only ${quantity} units of ${watts} ${typeName} are available.`);
        }
        if (!Number.isSafeInteger(after)) throw new MovementError(400, "Enter a valid whole quantity.");
        const next = { quantity: after, price: item.price ?? price };
        return {
            filter: { _id, quantity, price },
            next,
            line: { productId: _id, watts, typeName, quantity: item.quantity, price: next.price },
        };
    });

    const applied = [];
    try {
        if (session) {
            // Send the whole batch in one trip. A conflict aborts the transaction.
            const result = await LightWatts.bulkWrite(changes.map(({ filter, next }) => ({
                updateOne: { filter, update: { $set: next } },
            })), { session });
            if (result.matchedCount !== changes.length) {
                throw new MovementError(409, "Stock or price changed. Review the inventory and try again.");
            }
        } else {
            for (const change of changes) {
                const result = await LightWatts.updateOne(change.filter, { $set: change.next });
                if (!result.matchedCount) {
                    throw new MovementError(409, "Stock or price changed. Review the inventory and try again.");
                }
                applied.push(change);
            }
        }
        let history;
        if (writeReversal) {
            history = await writeReversal();
        } else {
            const movement = { reason, products: changes.map(({ line }) => line) };
            // On standalone MongoDB only retry the history merge, never the stock update.
            history = session
                ? await saveHistory(group, movement, session)
                : await retryHistoryConflict(() => saveHistory(group, movement, null));
        }
        return {
            data: history,
            updated: changes.map(({ filter, next }) => ({ _id: filter._id, ...next })),
        };
    } catch (error) {
        // Standalone MongoDB lacks transactions. Undo unchanged writes without overwriting newer edits.
        if (!session && applied.length) {
            const undo = await LightWatts.bulkWrite(applied.map(({ filter, next }) => ({
                updateOne: {
                    filter: { _id: filter._id, ...next },
                    update: { $set: { quantity: filter.quantity, price: filter.price } },
                },
            })));
            if (undo.matchedCount !== applied.length) {
                throw new MovementError(500, "Stock changed during recovery. Check inventory and history before retrying.");
            }
        }
        throw error;
    }
}

async function updateStock(req, res, action) {
    try {
        const submitted = action === "record" ? parseMovement(req) : null;
        const execute = async (session) => {
            // Read the original row inside the same transaction as its reversal.
            const movement = submitted ?? await prepareReversal({
                id: req.params.id, revision: req.body?.revision, userId: req.user._id,
                restore: action === "restore", session,
            });
            return applyMovement(movement, session);
        };
        const db = LightWatts.db;
        await FinishingGoodsHistory.init();
        const topology = await db.db.command({ hello: 1 });
        const result = topology.setName || topology.msg === "isdbgrid"
            ? await retryHistoryConflict(() => db.transaction(execute))
            : await execute(null);
        res.json({ success: true, ...result });
    } catch (error) {
        if (error instanceof MovementError) return res.status(error.status).json({ message: error.message });
        if (error.name === "VersionError") {
            return res.status(409).json({ message: "Movement history changed. Refresh and try again." });
        }
        console.error("Finished goods update failed.", error.name);
        res.status(500).json({ message: "Could not confirm the movement. Check inventory and history before retrying." });
    }
}

const stockAction = (action) => (req, res) => updateStock(req, res, action);
router.patch("/updateProductStock/:productId", ...stockAccess, stockAction("record"));
router.patch("/bulkUpdateProducts", ...stockAccess, stockAction("record"));
router.delete("/finished-goods/history/:id", ...adminAccess, stockAction("delete"));
router.post("/finished-goods/history/:id/restore", ...adminAccess, stockAction("restore"));

router.get("/finished-goods/history/deleted", ...adminAccess, async (_req, res) => {
    try {
        const records = await FinishingGoodsHistory.find({ "deletedMovements.0": { $exists: true } })
            .select("+deletedMovements").lean();
        res.json(deletedHistory(records));
    } catch {
        res.status(500).json({ message: "Could not load deleted movements." });
    }
});

router.get("/getFinishingGoodsHistory", ...stockAccess, async (_req, res) => {
    try {
        const history = await FinishingGoodsHistory.find({ "products.0": { $exists: true } })
            .sort({ createdAt: -1, _id: -1 }).lean();
        res.json(groupedHistory(history));
    } catch {
        res.status(500).json({ message: "Could not load movement history." });
    }
});

export default router;

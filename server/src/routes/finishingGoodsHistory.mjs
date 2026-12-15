import { Router } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { FinishingGoodsHistory } from "../mongoose/schema/finishingGoodsHistory.mjs";
import { LightWatts } from "../mongoose/schema/lightWatts.mjs";
import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";

const router = Router();
const stockAccess = [isAuthenticated, requireRoles("Admin", "Finishing-goods-SK")];

class MovementError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function parseMovement(req) {
    const singleId = req.params.productId;
    const rows = singleId ? [req.body] : req.body;
    if (!Array.isArray(rows) || !rows.length || !["restock", "sale"].includes(rows[0]?.type)) {
        throw new MovementError(400, "Choose a sale or restock and at least one product.");
    }
    const { type, invoiceNumber = "", distributor = "", reason = "" } = rows[0];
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
        arithType: type,
        invoiceNumber: type === "sale" ? invoiceNumber.trim() : "",
        distributor: type === "sale" ? distributor.trim() : "",
        reason: reason.trim(),
    };
}

async function applyMovement({ items, ...details }, session) {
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
        const after = quantity + (details.arithType === "sale" ? -item.quantity : item.quantity);
        if (after < 0) {
            throw new MovementError(409, `Only ${quantity} units of ${watts} ${typeName} are available.`);
        }
        if (!Number.isSafeInteger(after)) throw new MovementError(400, "Enter a valid whole quantity.");
        const next = { quantity: after, price: item.price ?? price };
        return {
            filter: { _id, quantity, price },
            next,
            line: { watts, typeName, quantity: item.quantity, price: next.price },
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
        // Append each receipt or sale, even for a repeat date or invoice.
        const history = new FinishingGoodsHistory({ ...details, products: changes.map(({ line }) => line) });
        await history.save({ session });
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

async function recordMovement(req, res) {
    try {
        const movement = parseMovement(req);
        const db = LightWatts.db;
        const topology = await db.db.command({ hello: 1 });
        const result = topology.setName || topology.msg === "isdbgrid"
            ? await db.transaction((session) => applyMovement(movement, session))
            : await applyMovement(movement, null);
        res.json({ success: true, ...result });
    } catch (error) {
        if (error instanceof MovementError) return res.status(error.status).json({ message: error.message });
        console.error("Finished goods update failed.", error.name);
        res.status(500).json({ message: "Could not confirm the movement. Check inventory and history before retrying." });
    }
}

router.patch("/updateProductStock/:productId", ...stockAccess, recordMovement);
router.patch("/bulkUpdateProducts", ...stockAccess, recordMovement);

router.get("/getFinishingGoodsHistory", isAuthenticated, async (_req, res) => {
    try {
        res.json(await FinishingGoodsHistory.find().sort({ createdAt: -1, _id: -1 }));
    } catch {
        res.status(500).json({ message: "Could not load movement history." });
    }
});

export default router;

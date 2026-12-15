import { isObjectIdOrHexString, Types } from "mongoose";
import { FinishingGoodsHistory } from "../mongoose/schema/finishingGoodsHistory.mjs";
import { LightWatts } from "../mongoose/schema/lightWatts.mjs";
import { combineMovements, historyRevision, movementGroup, MovementError } from "./finishedGoodsHistory.mjs";

async function activeGroup(id, revision, session) {
    const record = await FinishingGoodsHistory.findById(id).session(session).lean();
    if (!record?.products.length) throw new MovementError(404, "This movement is no longer available.");
    const group = movementGroup(record);
    // Older entries have no businessDay and are combined at read time. Include exactly the displayed row.
    const candidates = await FinishingGoodsHistory.find({
        arithType: group.arithType, "products.0": { $exists: true },
        $or: [{ businessDay: group.businessDay }, { businessDay: { $exists: false } }],
    }).select("+deletedMovements").session(session);
    const records = candidates.filter((entry) => {
        const key = movementGroup(entry);
        return key.businessDay === group.businessDay && key.distributor === group.distributor &&
            key.invoiceNumber === group.invoiceNumber;
    });
    if (!records.length || historyRevision(records) !== revision) {
        throw new MovementError(409, "This movement changed. Refresh history and check the quantities before deleting.");
    }
    return records;
}

async function stockItems(lines, session) {
    // Resolve legacy names only when there is exactly one match. Save that ID for future restores.
    const legacy = lines.filter((line) => !line.productId);
    if (legacy.length) {
        const variants = await LightWatts.find({
            $or: legacy.map(({ watts, typeName }) => ({ watts, typeName })),
        }).select("watts typeName").session(session).lean();
        for (const line of legacy) {
            const matches = variants.filter((v) => v.watts === line.watts && v.typeName === line.typeName);
            if (matches.length !== 1) {
                throw new MovementError(409, `Cannot identify ${line.watts} ${line.typeName} in inventory.`);
            }
            line.productId = matches[0]._id;
        }
    }
    const items = new Map();
    for (const line of lines) {
        const id = line.productId.toString();
        const quantity = (items.get(id)?.quantity ?? 0) + line.quantity;
        if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || !Number.isSafeInteger(quantity)) {
            throw new MovementError(409, "This movement has invalid quantities. Check the original record.");
        }
        items.set(id, { quantity });
    }
    return items;
}

async function saveGroup(changes, session) {
    const applied = [];
    try {
        for (const change of changes) {
            change.record.set(change.next);
            await change.record.save({ session });
            applied.push(change);
        }
    } catch (error) {
        // On standalone MongoDB compensate earlier legacy documents using their version checks.
        if (!session) {
            for (const { record, before } of applied.reverse()) {
                record.set(before);
                await record.save();
            }
        }
        throw error;
    }
}

export async function prepareReversal({ id, revision, userId, restore, session }) {
    if (!isObjectIdOrHexString(id)) throw new MovementError(400, "Choose a valid movement.");
    const records = restore
        ? await FinishingGoodsHistory.find({ "deletedMovements._id": id }).select("+deletedMovements").session(session)
        : await activeGroup(id, revision, session);
    if (!records.length) throw new MovementError(404, "This deletion has already been undone or is unavailable.");
    const type = records[0].arithType;
    if (!["sale", "restock"].includes(type)) throw new MovementError(409, "Unknown movement type.");

    const deletionId = restore ? new Types.ObjectId(id) : new Types.ObjectId();
    const deletedAt = new Date();
    const lines = [];
    const changes = records.map((record) => {
        const { reason, products, deletedMovements = [] } = record.toObject();
        const before = { reason, products, deletedMovements };
        if (restore) {
            const removed = deletedMovements.find((entry) => entry._id.equals(deletionId));
            lines.push(...removed.products);
            // Later receipts or sales for this same day and invoice remain in place.
            const next = combineMovements([before, removed]);
            next.deletedMovements = deletedMovements.filter((entry) => entry !== removed);
            return { record, before, next };
        }
        const removed = {
            _id: deletionId, deletedAt, deletedBy: userId, reason,
            products: products.map((line) => ({ ...line })),
        };
        lines.push(...removed.products);
        const next = { reason: "", products: [], deletedMovements: [...deletedMovements, removed] };
        return { record, before, next };
    });
    const items = await stockItems(lines, session);
    const opposite = type === "sale" ? "restock" : "sale";
    return {
        items,
        group: { arithType: restore ? type : opposite },
        async writeReversal() {
            await saveGroup(changes, session);
            return { deletionId, restored: restore };
        },
    };
}

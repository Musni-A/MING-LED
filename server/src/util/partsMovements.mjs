import { Types } from 'mongoose';
import { LightWatts } from '../mongoose/schema/lightWatts.mjs';
import { PartsHistory } from '../mongoose/schema/partsHistory.mjs';

export class PartsMovementError extends Error {
    constructor(status, message, details = {}) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

async function mergeMovement(day, movement, session, restoring = false) {
    const { typeName, watts, productId, arithType } = movement;
    const matches = day.partsOfWatts.filter((row) =>
        row.arithType === arithType && row.typeName === typeName && row.watts === watts
    );
    let entry = matches.find((row) => row.productId?.equals(productId));
    if (!entry && matches.some((row) => !row.productId)) {
        // Never bind an ambiguous legacy card to the next variant that receives stock.
        const other = await LightWatts.exists({ typeName, watts, _id: { $ne: productId } }).session(session);
        if (!other) entry = matches.find((row) => !row.productId);
    }
    if (!entry) {
        day.partsOfWatts.push(movement);
        return day.partsOfWatts.at(-1);
    }
    entry.productId = movement.productId;
    if (!restoring) entry.price = movement.price;
    for (const part of movement.parts) {
        const previous = entry.parts.find((item) => item.partsName === part.partsName);
        if (previous) previous.quantity += part.quantity;
        else entry.parts.push(part);
    }
    return entry;
}

function adjustedParts(product, changes, operation, reversing) {
    const quantities = new Map();
    const status = reversing ? 409 : 400;
    if (!['add', 'subtract'].includes(operation) || !changes.length) {
        throw new PartsMovementError(status, 'Invalid parts movement.');
    }
    for (const { partsName, quantity } of changes) {
        if (!Number.isFinite(quantity) || quantity < 0 || quantities.has(partsName)) {
            throw new PartsMovementError(status, 'Check the part names and quantities in this movement.');
        }
        quantities.set(partsName, quantity);
    }
    const missingParts = [...quantities.keys()].filter((name) =>
        product.parts.filter((part) => part.partsName === name).length !== 1
    );
    if (missingParts.length) {
        throw new PartsMovementError(status, 'Missing or ambiguous parts: ' + missingParts.join(', '), { missingParts });
    }
    const insufficientParts = [];
    const result = product.parts.map((part) => {
        const amount = quantities.get(part.partsName) ?? 0;
        const quantity = operation === 'add' ? part.quantity + amount : part.quantity - amount;
        if (!Number.isFinite(quantity) || quantity > Number.MAX_SAFE_INTEGER) {
            throw new PartsMovementError(status, 'Enter a valid part quantity.');
        }
        if (quantity < 0) {
            insufficientParts.push({
                partsName: part.partsName, available: part.quantity, requested: amount,
                shortage: -quantity, operation,
            });
        }
        return { ...part, quantity };
    });
    if (insufficientParts.length) {
        const part = insufficientParts[0];
        throw new PartsMovementError(status,
            `Insufficient stock for ${part.partsName}. Available ${part.available}, required ${part.requested}.`,
            { insufficientParts });
    }
    return result;
}

// Stock and the corresponding history card are written together. Only the parts array changes.
async function saveMovement(day, product, parts, session) {
    const updated = await LightWatts.findOneAndUpdate(
        { _id: product._id, parts: product.parts },
        { $set: { parts } },
        { returnDocument: 'after', runValidators: true, lean: true, session }
    );
    if (!updated) throw new PartsMovementError(409, 'Parts inventory changed. Refresh and try again.');
    try {
        await day.save({ session });
        return updated;
    } catch (error) {
        // Standalone MongoDB has no transactions. Never overwrite a concurrent edit during recovery.
        if (!session) {
            const undo = await LightWatts.updateOne(
                { _id: product._id, parts: updated.parts }, { $set: { parts: product.parts } }
            );
            if (!undo.matchedCount) {
                throw new PartsMovementError(500, 'Stock changed during recovery. Check parts inventory and history.');
            }
        }
        throw error;
    }
}

async function withHistory(work, retryMerge = false) {
    await PartsHistory.init();
    const db = PartsHistory.db;
    const topology = await db.db.command({ hello: 1 });
    for (let attempt = 0; ; attempt++) {
        try {
            return topology.setName || topology.msg === 'isdbgrid'
                ? await db.transaction(work)
                : await work(null);
        } catch (error) {
            const conflict = error.name === 'VersionError' || (error.code === 11000 && error.keyPattern?.businessDay);
            if (!conflict) throw error;
            if (!retryMerge || attempt >= 3) {
                throw new PartsMovementError(409, 'Parts history changed. Refresh and try again.');
            }
        }
    }
}

export async function recordPartsMovement({ id, date, arithType, parts }) {
    const product = await LightWatts.findById(id).lean();
    if (!product) throw new PartsMovementError(404, 'Product variant not found.');
    const next = adjustedParts(product, parts, arithType, false);
    return withHistory(async (session) => {
        const day = await PartsHistory.findOne({ date }).session(session) ??
            new PartsHistory({ date, businessDay: date });
        const movement = await mergeMovement(day, {
            productId: product._id, watts: product.watts, typeName: product.typeName,
            price: product.price, arithType, parts,
        }, session);
        const updated = await saveMovement(day, product, next, session);
        return { before: product.parts, updated, movementId: movement._id };
    }, true);
}

async function movementProduct(movement, session) {
    const { productId, watts, typeName } = movement;
    // Only older history lacks an ID. Refuse to guess if more than one variant matches.
    const query = productId ? { _id: productId, watts, typeName } : { watts, typeName };
    const products = await LightWatts.find(query).limit(2).session(session).lean();
    if (products.length !== 1) {
        throw new PartsMovementError(409, `Cannot identify ${watts} ${typeName} in parts inventory.`);
    }
    return products[0];
}

export function reversePartsMovement({ id, revision, restore, userId }) {
    return withHistory(async (session) => {
        const field = restore ? 'deletedMovements._id' : 'partsOfWatts._id';
        const day = await PartsHistory.findOne({ [field]: id }).select('+deletedMovements').session(session);
        if (!day) throw new PartsMovementError(404, 'This movement is no longer available. Refresh history.');
        if (!restore && revision !== (day.__v ?? 0)) {
            throw new PartsMovementError(409, 'Parts history changed. Refresh and check the quantities before deleting.');
        }

        const deletion = restore ? day.deletedMovements.id(id) : null;
        const movement = (restore ? deletion.movement : day.partsOfWatts.id(id)).toObject();
        const product = await movementProduct(movement, session);
        movement.productId = product._id;
        const operation = restore ? movement.arithType : { add: 'subtract', subtract: 'add' }[movement.arithType];
        const next = adjustedParts(product, movement.parts, operation, true);
        const deletionId = restore ? deletion._id : new Types.ObjectId();
        if (restore) {
            await mergeMovement(day, movement, session, true);
            day.deletedMovements.pull(id);
        } else {
            day.partsOfWatts.pull(id);
            day.deletedMovements ??= [];
            day.deletedMovements.push({ _id: deletionId, deletedAt: new Date(), deletedBy: userId, movement });
        }
        await saveMovement(day, product, next, session);
        return { deletionId, restored: restore };
    });
}

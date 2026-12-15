import mongoose from 'mongoose';
import { movementDay } from '../../util/movementDate.mjs';

const movement = new mongoose.Schema({
    productId: mongoose.Schema.Types.ObjectId,
    arithType: { type: String, required: true },
    watts: { type: String, required: true },
    typeName: { type: String, required: true },
    price: { type: Number, required: true },
    parts: [{
        partsName: { type: String, required: true },
        quantity: { type: Number, required: true },
    }]
});

const partsHistorySchema = new mongoose.Schema({
    date: { type: Date, default: () => movementDay(), required: true },
    businessDay: String,
    partsOfWatts: [movement],
    deletedMovements: {
        type: [{
            deletedAt: { type: Date, required: true },
            deletedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
            movement: { type: movement, required: true },
        }],
        default: undefined,
        select: false,
    },
}, { optimisticConcurrency: true });

// Concurrent first saves must share a day. Older records can still be read by date.
partsHistorySchema.index({ businessDay: 1 }, {
    unique: true, partialFilterExpression: { businessDay: { $exists: true } },
});

export const PartsHistory = mongoose.model('partsHistory', partsHistorySchema);

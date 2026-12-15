import mongoose from 'mongoose';

const productLine = new mongoose.Schema({
  productId: mongoose.Schema.Types.ObjectId, // Older movements only have the variant name.
  watts: { type: String, required: true },
  typeName: { type: String, required: true },
  quantity: { type: Number, required: true },
  price: { type: Number, required: true }
});

const finishingGoodsHistorySchema = new mongoose.Schema({
  businessDay: String,
  invoiceNumber: { type: String, default: "" },
  distributor: { type: String, default: "" },
  // Each incoming note is limited to 250 characters before notes are combined.
  reason: { type: String, trim: true },
  arithType: { type: String, required: true },
  products: [productLine],
  // Keep deleted lines separate so later saves to the same day/invoice can still be undone independently.
  deletedMovements: {
    type: [{
      deletedAt: { type: Date, required: true },
      deletedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
      reason: String,
      products: [productLine],
    }],
    default: undefined,
    select: false,
  },
  date: { type: Date, default: Date.now }
}, { timestamps: true, optimisticConcurrency: true });

// Existing per-movement records have no businessDay and may share the same key.
finishingGoodsHistorySchema.index(
  { businessDay: 1, arithType: 1, distributor: 1, invoiceNumber: 1 },
  { unique: true, partialFilterExpression: { businessDay: { $exists: true } } }
);

export const FinishingGoodsHistory = mongoose.model('FinishingGoodsHistory', finishingGoodsHistorySchema);

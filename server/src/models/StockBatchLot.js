import mongoose from 'mongoose';

export const BATCH_LOT_SOURCE_TYPES = ['GRN', 'PRODUCTION', 'OPENING', 'TRANSFER', 'ADJUSTMENT'];
export const BATCH_LOT_STATUSES = ['active', 'exhausted', 'expired', 'cancelled'];

const stockBatchLotSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    warehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: [true, 'Warehouse reference is required'],
      index: true,
    },
    stockItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Stock Item reference is required'],
      index: true,
    },
    lotNumber: {
      type: String,
      required: [true, 'Lot number is required'],
      trim: true,
    },
    receivedDate: {
      type: Date,
      required: [true, 'Received date is required'],
      default: Date.now,
    },
    manufactureDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
      index: true,
    },
    initialQty: {
      type: Number,
      required: [true, 'Initial quantity is required'],
      min: [0, 'Initial quantity cannot be negative'],
    },
    remainingQty: {
      type: Number,
      required: [true, 'Remaining quantity is required'],
      min: [0, 'Remaining quantity cannot be negative'],
    },
    unitCost: {
      type: Number,
      required: [true, 'Unit cost is required'],
      min: [0, 'Unit cost cannot be negative'],
    },
    sourceType: {
      type: String,
      enum: BATCH_LOT_SOURCE_TYPES,
      default: 'GRN',
    },
    sourceDocId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
    },
    sourceRefId: {
      type: String,
      trim: true,
      default: null,
    },
    status: {
      type: String,
      enum: BATCH_LOT_STATUSES,
      default: 'active',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

stockBatchLotSchema.index({
  company: 1,
  warehouse: 1,
  stockItem: 1,
  status: 1,
  expiryDate: 1,
  receivedDate: 1,
});

stockBatchLotSchema.index(
  { company: 1, sourceRefId: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceRefId: { $type: 'string', $gt: '' } },
  }
);

stockBatchLotSchema.index({ company: 1, sourceType: 1, sourceDocId: 1 });

const StockBatchLot = mongoose.model('StockBatchLot', stockBatchLotSchema);
export default StockBatchLot;

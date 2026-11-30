import mongoose from 'mongoose';

export const BATCH_TYPES = [
  'Breeder Flock',
  'Hatchery Batch',
  'Broiler Batch',
  'Layer Flock',
  'Feed Production Batch',
  'Other',
];

const operationalBatchSchema = new mongoose.Schema(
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
      index: true,
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Division',
      default: null,
      index: true,
    },
    code: {
      type: String,
      required: [true, 'Batch / flock code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Batch code cannot exceed 30 characters'],
    },
    name: {
      type: String,
      required: [true, 'Batch / flock name is required'],
      trim: true,
      maxlength: [150, 'Batch name cannot exceed 150 characters'],
    },
    batchType: {
      type: String,
      enum: BATCH_TYPES,
      default: 'Broiler Batch',
      index: true,
    },
    costCentre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    warehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    startDate: {
      type: Date,
      default: null,
    },
    expectedEndDate: {
      type: Date,
      default: null,
    },
    openingQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Opening quantity cannot be negative'],
    },
    status: {
      type: String,
      enum: ['active', 'closed', 'inactive'],
      default: 'active',
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Remarks cannot exceed 500 characters'],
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

operationalBatchSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

operationalBatchSchema.index({ company: 1, branch: 1, status: 1 });
operationalBatchSchema.index({ company: 1, batchType: 1 });

const OperationalBatch = mongoose.model('OperationalBatch', operationalBatchSchema);
export default OperationalBatch;

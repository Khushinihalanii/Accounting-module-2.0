import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Hatchery Hatcher Transfer (Phase 3)
 * Records transfer of viable eggs from Setter to Hatcher machine for an Incubation Batch
 * that has passed Candling and reached 'Ready for Transfer', maintaining Setter -> Hatcher traceability.
 */
const hatcheryHatcherTransferSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch reference is required'],
      index: true,
    },
    transferNumber: {
      type: String,
      required: [true, 'Transfer number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Transfer number cannot exceed 40 characters'],
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    sourceSetterMachine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      required: [true, 'Source Setter machine reference is required'],
    },
    targetHatcherMachine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      required: [true, 'Target Hatcher machine reference is required'],
      index: true,
    },
    transferDate: {
      type: Date,
      required: [true, 'Transfer date is required'],
      index: true,
    },
    transferDateKey: {
      type: String,
      required: [true, 'Transfer date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Transfer date key must be YYYY-MM-DD'],
    },
    transferTime: {
      type: String,
      required: [true, 'Transfer time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Transfer time must be in HH:mm format'],
    },
    eggsTransferred: {
      type: Number,
      required: [true, 'Transferred egg quantity is required'],
      min: [1, 'Transferred egg quantity must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Transferred egg quantity must be a positive whole integer.',
      },
    },
    basketsUsed: {
      type: Number,
      default: 0,
      min: [0, 'Baskets used cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Baskets used must be a non-negative integer.',
      },
    },
    operatorEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Transfer operator (Employee) is required'],
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'hatchery_hatcher_transfers',
  }
);

hatcheryHatcherTransferSchema.index({ company: 1, transferNumber: 1 }, { unique: true });
hatcheryHatcherTransferSchema.index({ company: 1, branch: 1, transferDateKey: -1 });
hatcheryHatcherTransferSchema.index({ company: 1, batch: 1, createdAt: 1 });
hatcheryHatcherTransferSchema.index({ company: 1, targetHatcherMachine: 1 });

const HatcheryHatcherTransfer = mongoose.model(
  'HatcheryHatcherTransfer',
  hatcheryHatcherTransferSchema
);
export default HatcheryHatcherTransfer;

import mongoose from 'mongoose';

const { Schema } = mongoose;

export const EGG_GRADING_STATUSES = ['draft', 'pending_approval', 'approved'];

function nonNegativeIntegerValidator(v) {
  return Number.isInteger(v) && v >= 0;
}

/**
 * Breeder Daily Egg Grading
 * Classifies daily collected eggs for a Daily Shed Performance Log into four categories:
 * - hatchingEggs (hatching_eggs)
 * - commercialTableEggs (commercial_table_eggs)
 * - crackedEggs (cracked_eggs)
 * - wasteEggs (waste_eggs)
 * - totalEggs (total_eggs, computed on server)
 *
 * `eggGradingId` provides the unique ERP document number (EGD-0001).
 * `dailyLog` references `BreederDailyLog` (`shed_log_id`), enforced unique per company
 * so duplicate grading records for the same Daily Shed Log are prevented.
 *
 * Inventory integration is intentionally decoupled: this model stores operational
 * grading quantities in MongoDB without creating egg stock, inventory transactions,
 * or accounting journal entries.
 */
const breederEggGradingSchema = new Schema(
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
      default: null,
      index: true,
    },
    eggGradingId: {
      type: String,
      required: [true, 'Egg grading ID is required'],
      trim: true,
      uppercase: true,
    },
    dailyLog: {
      type: Schema.Types.ObjectId,
      ref: 'BreederDailyLog',
      required: [true, 'Daily Shed Performance Log reference is required'],
      index: true,
    },
    logDate: {
      type: Date,
      required: [true, 'Log date is required'],
      index: true,
    },
    logDateKey: {
      type: String,
      required: [true, 'Date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date key must be in YYYY-MM-DD format'],
      index: true,
    },
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      required: [true, 'Shed reference is required'],
      index: true,
    },
    flock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      required: [true, 'Flock reference is required'],
      index: true,
    },
    hatchingEggs: {
      type: Number,
      required: [true, 'Hatching eggs quantity is required'],
      min: [0, 'Hatching eggs cannot be negative'],
      validate: {
        validator: nonNegativeIntegerValidator,
        message: 'Hatching eggs must be a non-negative whole integer.',
      },
      default: 0,
    },
    commercialTableEggs: {
      type: Number,
      required: [true, 'Commercial/table eggs quantity is required'],
      min: [0, 'Commercial/table eggs cannot be negative'],
      validate: {
        validator: nonNegativeIntegerValidator,
        message: 'Commercial/table eggs must be a non-negative whole integer.',
      },
      default: 0,
    },
    crackedEggs: {
      type: Number,
      required: [true, 'Cracked eggs quantity is required'],
      min: [0, 'Cracked eggs cannot be negative'],
      validate: {
        validator: nonNegativeIntegerValidator,
        message: 'Cracked eggs must be a non-negative whole integer.',
      },
      default: 0,
    },
    wasteEggs: {
      type: Number,
      required: [true, 'Waste eggs quantity is required'],
      min: [0, 'Waste eggs cannot be negative'],
      validate: {
        validator: nonNegativeIntegerValidator,
        message: 'Waste eggs must be a non-negative whole integer.',
      },
      default: 0,
    },
    totalEggs: {
      type: Number,
      required: [true, 'Total eggs quantity is required'],
      min: [0, 'Total eggs cannot be negative'],
      validate: {
        validator: nonNegativeIntegerValidator,
        message: 'Total eggs must be a non-negative whole integer.',
      },
      default: 0,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: EGG_GRADING_STATUSES,
        message: 'Status must be draft, pending_approval, or approved.',
      },
      default: 'draft',
      index: true,
    },
    // Reserved integration hook fields for future Inventory team connection
    inventorySyncStatus: {
      type: String,
      enum: ['pending_integration', 'synced', 'not_applicable'],
      default: 'pending_integration',
    },
    inventoryVoucherRef: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryVoucher',
      default: null,
    },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'breeder_egg_gradings',
  }
);

breederEggGradingSchema.index(
  { company: 1, dailyLog: 1 },
  {
    unique: true,
    partialFilterExpression: {
      dailyLog: { $exists: true },
    },
  }
);
breederEggGradingSchema.index(
  { company: 1, eggGradingId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      eggGradingId: { $type: 'string' },
    },
  }
);
breederEggGradingSchema.index({ company: 1, logDateKey: -1, status: 1 });
breederEggGradingSchema.index({ company: 1, shed: 1, logDateKey: -1 });
breederEggGradingSchema.index({ company: 1, flock: 1, logDateKey: -1 });

const BreederEggGrading = mongoose.model('BreederEggGrading', breederEggGradingSchema);

export default BreederEggGrading;

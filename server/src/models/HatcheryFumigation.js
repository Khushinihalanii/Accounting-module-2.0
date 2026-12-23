import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Hatchery Egg Fumigation Log (Phase 3)
 * Records fumigation treatments linked to Egg Grading and/or Egg Inward records,
 * referencing a chemical item from HatcheryTestInventoryMaster (`fumigant_item`).
 * Intentionally does NOT create stock deductions or InventoryVouchers.
 */
const hatcheryFumigationSchema = new Schema(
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
    fumigationNumber: {
      type: String,
      required: [true, 'Fumigation number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Fumigation number cannot exceed 40 characters'],
    },
    eggInward: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryEggInward',
      default: null,
      index: true,
    },
    eggGrading: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryEggGrading',
      default: null,
      index: true,
    },
    fumigationDate: {
      type: Date,
      required: [true, 'Fumigation date is required'],
      index: true,
    },
    fumigationDateKey: {
      type: String,
      required: [true, 'Fumigation date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Fumigation date key must be in YYYY-MM-DD format'],
      index: true,
    },
    chemicalItem: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryTestInventoryMaster',
      required: [true, 'Fumigation chemical selection is required'],
      index: true,
    },
    chemicalNameSnapshot: {
      type: String,
      trim: true,
      maxlength: [160, 'Chemical name snapshot cannot exceed 160 characters'],
      default: '',
    },
    quantity: {
      type: Number,
      required: [true, 'Chemical quantity is required'],
      min: [0.0001, 'Chemical quantity must be greater than zero'],
    },
    unit: {
      type: String,
      required: [true, 'Unit is required'],
      trim: true,
      maxlength: [30, 'Unit cannot exceed 30 characters'],
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Start time must be in HH:mm format'],
    },
    endTime: {
      type: String,
      required: [true, 'End time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'End time must be in HH:mm format'],
    },
    performedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Performed By (Employee) is required'],
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    inventorySyncStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration'],
      default: 'not_applicable',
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
    collection: 'hatchery_fumigations',
  }
);

hatcheryFumigationSchema.index({ company: 1, fumigationNumber: 1 }, { unique: true });
hatcheryFumigationSchema.index({ company: 1, branch: 1, fumigationDateKey: -1 });

const HatcheryFumigation = mongoose.model('HatcheryFumigation', hatcheryFumigationSchema);
export default HatcheryFumigation;

import mongoose from 'mongoose';

const { Schema } = mongoose;

export const EGG_INWARD_SOURCE_TYPES = ['breeder_farm', 'external_supplier'];
export const EGG_INWARD_STATUSES = ['draft', 'pending_approval', 'approved', 'rejected'];
export const EGG_CONDITION_OPTIONS = [
  'Good',
  'Fair',
  'Average',
  'Damaged / Cracked',
  'Soiled / Dirty',
  'Mixed',
];

const attachmentSchema = new Schema(
  {
    fileName: { type: String, trim: true, maxlength: 255, default: '' },
    mimeType: { type: String, trim: true, maxlength: 120, default: '' },
    size: { type: Number, min: 0, default: 0 },
    dataUrl: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

function nonNegativeIntegerOrNullValidator(v) {
  if (v === null || v === undefined) return true;
  return Number.isInteger(v) && v >= 0;
}

/**
 * Hatchery Egg Inward (Phase 2)
 * Branch-scoped inward receipt for hatching eggs arriving from either:
 *   1. An approved Breeder Egg Dispatch destined for this Hatchery branch
 *   2. An External Supplier (Vendor Master)
 *
 * Enforces strict quantity reconciliation:
 *   acceptedEggs = eggsReceived - transitBrokenEggs - otherRejectedEggs
 * Only approved inward records become `eligibleForGrading = true` for Phase 3.
 *
 * Inventory / Godown stock mutations and accounting voucher postings are intentionally
 * excluded in this phase until Inventory/Godown is activated.
 */
const hatcheryEggInwardSchema = new Schema(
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
      required: [true, 'Hatchery branch reference is required'],
      index: true,
    },
    inwardNumber: {
      type: String,
      required: [true, 'Inward number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Inward number cannot exceed 40 characters'],
    },
    inwardDate: {
      type: Date,
      required: [true, 'Inward date is required'],
      index: true,
    },
    inwardDateKey: {
      type: String,
      required: [true, 'Inward date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Inward date key must be in YYYY-MM-DD format'],
      index: true,
    },
    sourceType: {
      type: String,
      required: [true, 'Source type is required'],
      enum: {
        values: EGG_INWARD_SOURCE_TYPES,
        message: 'Source type must be breeder_farm or external_supplier.',
      },
      index: true,
    },
    breederDispatch: {
      type: Schema.Types.ObjectId,
      ref: 'BreederEggDispatch',
      default: null,
      index: true,
    },
    sourceBranch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    sourceFlock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      default: null,
      index: true,
    },
    sourceShed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      default: null,
    },
    breed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederBreed',
      default: null,
      index: true,
    },
    supplierVendor: {
      type: Schema.Types.ObjectId,
      ref: 'Vendor',
      default: null,
      index: true,
    },
    sourceName: {
      type: String,
      trim: true,
      maxlength: [200, 'Source name cannot exceed 200 characters'],
      default: '',
    },
    dispatchReferenceSnapshot: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [60, 'Dispatch reference cannot exceed 60 characters'],
      default: '',
    },
    challanReference: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [100, 'Challan reference cannot exceed 100 characters'],
      default: '',
    },

    // Transport & Receiving Staff
    transporter: {
      type: Schema.Types.ObjectId,
      ref: 'Transporter',
      default: null,
    },
    transporterName: {
      type: String,
      trim: true,
      maxlength: [150, 'Transporter name cannot exceed 150 characters'],
      default: '',
    },
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [40, 'Vehicle number cannot exceed 40 characters'],
      default: '',
    },
    driverName: {
      type: String,
      trim: true,
      maxlength: [120, 'Driver name cannot exceed 120 characters'],
      default: '',
    },
    driverContact: {
      type: String,
      trim: true,
      maxlength: [30, 'Driver contact cannot exceed 30 characters'],
      default: '',
    },
    transportDetails: {
      type: String,
      trim: true,
      maxlength: [500, 'Transport details cannot exceed 500 characters'],
      default: '',
    },
    receivedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
      index: true,
    },

    // Egg Quantities & Reconciliation
    eggsDispatched: {
      type: Number,
      default: null,
      validate: {
        validator: nonNegativeIntegerOrNullValidator,
        message: 'Eggs dispatched must be a non-negative whole integer.',
      },
    },
    eggsReceived: {
      type: Number,
      required: [true, 'Eggs received is required'],
      min: [1, 'Eggs received must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Eggs received must be a positive whole integer.',
      },
    },
    transitBrokenEggs: {
      type: Number,
      default: 0,
      min: [0, 'Transit broken eggs cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Transit broken eggs must be a non-negative whole integer.',
      },
    },
    otherRejectedEggs: {
      type: Number,
      default: 0,
      min: [0, 'Other rejected/damaged eggs cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Other rejected/damaged eggs must be a non-negative whole integer.',
      },
    },
    acceptedEggs: {
      type: Number,
      required: [true, 'Accepted eggs is required'],
      min: [0, 'Accepted eggs cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Accepted eggs must be a non-negative whole integer.',
      },
    },
    reconciliationDifference: {
      type: Number,
      default: null,
      validate: {
        validator: (v) => v === null || v === undefined || Number.isInteger(v),
        message: 'Reconciliation difference must be a whole integer or null.',
      },
    },

    // Receiving Conditions
    eggCondition: {
      type: String,
      trim: true,
      maxlength: [60, 'Egg condition cannot exceed 60 characters'],
      default: '',
    },
    arrivalTemperature: {
      type: Number,
      default: null,
    },
    arrivalTempUnit: {
      type: String,
      enum: ['C', 'F'],
      default: 'C',
    },
    qualityObservations: {
      type: String,
      trim: true,
      maxlength: [1000, 'Quality observations cannot exceed 1000 characters'],
      default: '',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    attachment: {
      type: attachmentSchema,
      default: null,
    },

    // Workflow & Phase 3 Grading Readiness Hook
    status: {
      type: String,
      enum: {
        values: EGG_INWARD_STATUSES,
        message: 'Status must be draft, pending_approval, approved, or rejected.',
      },
      default: 'draft',
      index: true,
    },
    eligibleForGrading: {
      type: Boolean,
      default: false,
      index: true,
    },
    inventorySyncStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration', 'synced'],
      default: 'pending_integration',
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
    rejectedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [500, 'Rejection reason cannot exceed 500 characters'],
      default: '',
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
    collection: 'hatchery_egg_inwards',
  }
);

hatcheryEggInwardSchema.index({ company: 1, inwardNumber: 1 }, { unique: true });

// Atomically prevent the same Breeder Egg Dispatch from having multiple active/non-rejected inwards
hatcheryEggInwardSchema.index(
  { company: 1, breederDispatch: 1 },
  {
    unique: true,
    partialFilterExpression: {
      breederDispatch: { $type: 'objectId' },
      status: { $in: ['draft', 'pending_approval', 'approved'] },
    },
  }
);

hatcheryEggInwardSchema.index({ company: 1, branch: 1, inwardDateKey: -1, status: 1 });
hatcheryEggInwardSchema.index({ company: 1, branch: 1, status: 1, eligibleForGrading: 1 });

const HatcheryEggInward = mongoose.model('HatcheryEggInward', hatcheryEggInwardSchema);
export default HatcheryEggInward;

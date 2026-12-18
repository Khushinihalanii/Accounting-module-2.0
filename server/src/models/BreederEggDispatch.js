import mongoose from 'mongoose';

const { Schema } = mongoose;

export const EGG_DISPATCH_STATUSES = ['draft', 'pending_approval', 'approved'];

function nonNegativeIntegerOrNullValidator(v) {
  if (v === null || v === undefined) return true;
  return Number.isInteger(v) && v >= 0;
}

/**
 * Breeder Hatching Egg Dispatch
 * Records hatching egg dispatches from a Breeder Flock / Batch to a destination
 * Hatchery / Branch with optional challan / QR reference and receiving reconciliation.
 *
 * Inventory `transferStock()` integration is intentionally excluded and decoupled:
 * no stock balances, stock movements, or inventory transactions are mutated here.
 */
const breederEggDispatchSchema = new Schema(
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
    dispatchId: {
      type: String,
      required: [true, 'Dispatch ID is required'],
      trim: true,
      uppercase: true,
    },
    flock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      required: [true, 'Flock / Batch reference is required'],
      index: true,
    },
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      default: null,
      index: true,
    },
    destinationBranch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Destination Hatchery / Branch reference is required'],
      index: true,
    },
    dispatchDate: {
      type: Date,
      required: [true, 'Dispatch date is required'],
      index: true,
    },
    dispatchDateKey: {
      type: String,
      required: [true, 'Dispatch date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Dispatch date key must be in YYYY-MM-DD format'],
      index: true,
    },
    quantityDispatched: {
      type: Number,
      required: [true, 'Quantity dispatched is required'],
      min: [1, 'Quantity dispatched must be a positive integer'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Quantity dispatched must be a positive whole integer.',
      },
    },
    challanRef: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [100, 'Challan / QR reference cannot exceed 100 characters'],
      default: '',
    },
    // Receiving / reconciliation fields remain null until receiving details are entered
    quantityReceived: {
      type: Number,
      default: null,
      validate: {
        validator: nonNegativeIntegerOrNullValidator,
        message: 'Quantity received must be a non-negative whole integer.',
      },
    },
    transitBreakage: {
      type: Number,
      default: null,
      validate: {
        validator: nonNegativeIntegerOrNullValidator,
        message: 'Breakage count (transit breakage) must be a non-negative whole integer.',
      },
    },
    reconciliationCompleted: {
      type: Boolean,
      default: false,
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
        values: EGG_DISPATCH_STATUSES,
        message: 'Status must be draft, pending_approval, or approved.',
      },
      default: 'draft',
      index: true,
    },
    // Reserved integration hook fields for future Inventory `transferStock()` connection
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
    collection: 'breeder_egg_dispatches',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

breederEggDispatchSchema.virtual('transit_breakage').get(function getTransitBreakage() {
  return this.transitBreakage;
});

breederEggDispatchSchema.virtual('pendingReconciliation').get(function getPendingReconciliation() {
  const disp = Number(this.quantityDispatched || 0);
  const rec = this.quantityReceived !== null && this.quantityReceived !== undefined ? Number(this.quantityReceived) : 0;
  const brk = this.transitBreakage !== null && this.transitBreakage !== undefined ? Number(this.transitBreakage) : 0;
  return Math.max(0, disp - (rec + brk));
});

breederEggDispatchSchema.index(
  { company: 1, dispatchId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      dispatchId: { $type: 'string' },
    },
  }
);
breederEggDispatchSchema.index(
  { company: 1, challanRef: 1 },
  {
    unique: true,
    partialFilterExpression: {
      challanRef: { $type: 'string', $gt: '' },
    },
  }
);
breederEggDispatchSchema.index({ company: 1, dispatchDateKey: -1, status: 1 });
breederEggDispatchSchema.index({ company: 1, flock: 1, dispatchDateKey: -1 });
breederEggDispatchSchema.index({ company: 1, destinationBranch: 1, dispatchDateKey: -1 });

const BreederEggDispatch = mongoose.model('BreederEggDispatch', breederEggDispatchSchema);

export default BreederEggDispatch;

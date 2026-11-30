import mongoose from 'mongoose';

const allocatedBillItemSchema = new mongoose.Schema(
  {
    billVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
    },
    billReference: {
      type: String,
      trim: true,
      required: true,
    },
    billDate: {
      type: Date,
      default: null,
    },
    originalAmount: {
      type: Number,
      default: 0,
    },
    previousOutstanding: {
      type: Number,
      default: 0,
    },
    allocatedAmount: {
      type: Number,
      required: true,
      min: [0.01, 'Allocated amount must be positive'],
    },
    remainingOutstanding: {
      type: Number,
      default: 0,
    },
    isOpening: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const adjustedAdvanceItemSchema = new mongoose.Schema(
  {
    advanceVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      required: true,
    },
    advanceVoucherNumber: {
      type: String,
      trim: true,
      default: '',
    },
    adjustedAmount: {
      type: Number,
      required: true,
      min: [0.01, 'Adjusted amount must be positive'],
    },
    availableBefore: {
      type: Number,
      default: 0,
    },
    availableAfter: {
      type: Number,
      default: 0,
    },
  },
  { _id: true }
);

const manualBillAllocationSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    party: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Party Ledger reference is required'],
      index: true,
    },
    allocationDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    allocations: {
      type: [allocatedBillItemSchema],
      default: [],
    },
    advanceAdjustments: {
      type: [adjustedAdvanceItemSchema],
      default: [],
    },
    totalAllocatedAmount: {
      type: Number,
      required: true,
      min: [0.01, 'Total allocated amount must be positive'],
    },
    status: {
      type: String,
      enum: ['active', 'reverted'],
      default: 'active',
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    revertedAt: {
      type: Date,
      default: null,
    },
    revertedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    revertReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

manualBillAllocationSchema.index({ company: 1, party: 1, createdAt: -1 });

export default mongoose.models.ManualBillAllocation ||
  mongoose.model('ManualBillAllocation', manualBillAllocationSchema);

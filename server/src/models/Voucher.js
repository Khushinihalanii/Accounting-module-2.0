import mongoose from 'mongoose';

const costCentreAllocationSchema = new mongoose.Schema(
  {
    costCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCategory',
      required: [true, 'Cost category reference is required'],
    },
    costCentre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      required: [true, 'Cost centre reference is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Allocation amount is required'],
      min: [0.01, 'Allocation amount must be greater than zero'],
    },
    percentage: {
      type: Number,
      default: 0,
      min: [0, 'Percentage cannot be negative'],
      max: [100, 'Percentage cannot exceed 100%'],
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Allocation narration cannot exceed 200 characters'],
    },
  },
  { _id: true }
);

const voucherEntrySchema = new mongoose.Schema(
  {
    ledger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Ledger reference is required for each voucher entry row'],
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      default: null,
    },
    type: {
      type: String,
      enum: {
        values: ['Dr', 'Cr'],
        message: 'Entry type must be either Dr (Debit) or Cr (Credit)',
      },
      required: [true, 'Entry type (Dr/Cr) is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Row narration cannot exceed 500 characters'],
    },
    costCentreAllocations: {
      type: [costCentreAllocationSchema],
      default: [],
    },
  },
  { _id: true }
);

const editHistoryEntrySchema = new mongoose.Schema(
  {
    editedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    editedAt: {
      type: Date,
      default: Date.now,
    },
    voucherNumber: {
      type: String,
      trim: true,
    },
    date: {
      type: Date,
    },
    totalDebit: {
      type: Number,
      default: 0,
    },
    totalCredit: {
      type: Number,
      default: 0,
    },
    narration: {
      type: String,
      default: '',
    },
    changeSummary: {
      type: String,
      default: '',
    },
    previousSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    updatedSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: true }
);

const voucherSchema = new mongoose.Schema(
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
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      required: [true, 'Voucher type reference is required'],
      index: true,
    },
    voucherNumber: {
      type: String,
      required: [true, 'Voucher number is required'],
      trim: true,
      maxlength: [50, 'Voucher number cannot exceed 50 characters'],
    },
    numericalNumber: {
      type: Number,
      default: 0,
    },
    date: {
      type: Date,
      required: [true, 'Voucher date is required'],
      default: Date.now,
      index: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Reference number cannot exceed 50 characters'],
    },
    referenceDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['draft', 'posted', 'cancelled'],
      default: 'posted',
      index: true,
    },
    entries: {
      type: [voucherEntrySchema],
      validate: {
        validator: function (val) {
          // Draft vouchers can be saved with at least 1 row; posted vouchers require at least 2 rows
          if (this.status === 'posted') {
            return Array.isArray(val) && val.length >= 2;
          }
          return Array.isArray(val) && val.length >= 1;
        },
        message: 'A posted voucher must contain at least 2 debit/credit ledger entry rows.',
      },
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Narration cannot exceed 1000 characters'],
    },
    totalDebit: {
      type: Number,
      default: 0,
      min: [0, 'Total debit cannot be negative'],
    },
    totalCredit: {
      type: Number,
      default: 0,
      min: [0, 'Total credit cannot be negative'],
    },
    difference: {
      type: Number,
      default: 0,
    },
    postedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Cancellation reason cannot exceed 500 characters'],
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
    editHistory: {
      type: [editHistoryEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes
voucherSchema.index({ company: 1, date: -1 });
voucherSchema.index({ company: 1, status: 1, date: -1 });
voucherSchema.index({ company: 1, voucherType: 1, date: -1 });
voucherSchema.index({ company: 1, branch: 1, date: -1 });
voucherSchema.index({ company: 1, branch: 1, status: 1, date: -1 });
voucherSchema.index({ company: 1, branch: 1, voucherType: 1, date: -1 });
voucherSchema.index({ company: 1, 'entries.ledger': 1 });
voucherSchema.index({ company: 1, 'entries.costCentreAllocations.costCentre': 1 });
voucherSchema.index({ company: 1, 'entries.costCentreAllocations.costCategory': 1 });

// Ensure unique voucher number within company, branch, and voucher type.
// Enables independent voucher numbering per branch while preserving legacy (branch: null) uniqueness.
voucherSchema.index(
  { company: 1, branch: 1, voucherType: 1, voucherNumber: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

const Voucher = mongoose.model('Voucher', voucherSchema);
export default Voucher;


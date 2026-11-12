import mongoose from 'mongoose';

const creditLimitOverrideSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    ledger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Ledger reference is required'],
      index: true,
    },
    voucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
      index: true,
    },
    voucherNumber: {
      type: String,
      trim: true,
      default: '',
    },
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      default: null,
    },
    voucherDate: {
      type: Date,
      default: Date.now,
    },
    voucherAmount: {
      type: Number,
      default: 0,
    },
    creditLimit: {
      type: Number,
      required: true,
      min: 0,
    },
    currentOutstanding: {
      type: Number,
      required: true,
    },
    projectedOutstanding: {
      type: Number,
      required: true,
    },
    exceededAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    overrideReason: {
      type: String,
      required: [true, 'Override reason is mandatory when exceeding credit limit'],
      trim: true,
      maxlength: [500, 'Override reason cannot exceed 500 characters'],
    },
    overriddenBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User who approved override is required'],
    },
  },
  {
    timestamps: true,
  }
);

creditLimitOverrideSchema.index({ company: 1, ledger: 1, createdAt: -1 });
creditLimitOverrideSchema.index({ company: 1, createdAt: -1 });

const CreditLimitOverride = mongoose.model('CreditLimitOverride', creditLimitOverrideSchema);
export default CreditLimitOverride;


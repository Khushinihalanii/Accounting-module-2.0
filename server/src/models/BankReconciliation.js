import mongoose from 'mongoose';

const bankReconciliationAuditSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['reconciled', 'unreconciled', 'remarks_updated', 'statement_matched', 'statement_unmatched'],
      required: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    performedAt: {
      type: Date,
      default: Date.now,
    },
    previousBankDate: {
      type: Date,
      default: null,
    },
    newBankDate: {
      type: Date,
      default: null,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
  },
  { _id: true }
);

const bankReconciliationSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    bankLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Bank ledger reference is required'],
      index: true,
    },
    voucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      required: [true, 'Voucher reference is required'],
      index: true,
    },
    voucherEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Voucher entry row ID is required'],
    },
    voucherNumber: {
      type: String,
      trim: true,
      default: '',
    },
    voucherDate: {
      type: Date,
      required: true,
      index: true,
    },
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      default: null,
    },
    instrumentNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 100,
    },
    instrumentDate: {
      type: Date,
      default: null,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    entryType: {
      type: String,
      enum: ['Dr', 'Cr'],
      required: true,
    },
    particulars: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['unreconciled', 'reconciled'],
      default: 'unreconciled',
      index: true,
    },
    bankDate: {
      type: Date,
      default: null,
      index: true,
    },
    reconciledAt: {
      type: Date,
      default: null,
    },
    reconciledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    matchedStatementEntry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankStatementEntry',
      default: null,
    },
    matchType: {
      type: String,
      enum: ['manual', 'exact', 'partial', 'statement_exact', 'statement_fuzzy', 'rule', ''],
      default: '',
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    auditTrail: {
      type: [bankReconciliationAuditSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes
bankReconciliationSchema.index(
  { company: 1, bankLedger: 1, voucher: 1, voucherEntryId: 1 },
  { unique: true }
);
bankReconciliationSchema.index({ company: 1, bankLedger: 1, status: 1, voucherDate: -1 });
bankReconciliationSchema.index({ company: 1, bankLedger: 1, bankDate: -1 });

const BankReconciliation = mongoose.model('BankReconciliation', bankReconciliationSchema);
export default BankReconciliation;


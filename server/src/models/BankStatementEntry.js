import mongoose from 'mongoose';

const bankStatementEntrySchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    statement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankStatement',
      required: [true, 'Bank statement reference is required'],
      index: true,
    },
    bankLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Bank ledger reference is required'],
      index: true,
    },
    rowNumber: {
      type: Number,
      default: 0,
    },
    date: {
      type: Date,
      required: true,
      index: true,
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 100,
    },
    withdrawal: {
      type: Number,
      default: 0,
      min: 0,
    },
    deposit: {
      type: Number,
      default: 0,
      min: 0,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    type: {
      type: String,
      enum: ['Dr', 'Cr'], // Dr = bank withdrawal; Cr = bank deposit
      required: true,
    },
    balance: {
      type: Number,
      default: null,
    },
    status: {
      type: String,
      enum: ['unmatched', 'matched', 'partially_matched', 'ignored'],
      default: 'unmatched',
      index: true,
    },
    matchedVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
    },
    matchedEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    matchedBankReconciliation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankReconciliation',
      default: null,
    },
    matchedAt: {
      type: Date,
      default: null,
    },
    matchedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    matchType: {
      type: String,
      enum: ['manual', 'exact', 'partial', 'statement_exact', 'statement_fuzzy', 'rule', ''],
      default: '',
    },
    matchRemarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

bankStatementEntrySchema.index({ company: 1, bankLedger: 1, date: 1, referenceNumber: 1, amount: 1 });
bankStatementEntrySchema.index({ company: 1, bankLedger: 1, status: 1 });
bankStatementEntrySchema.index({ company: 1, statement: 1, rowNumber: 1 });

const BankStatementEntry = mongoose.model('BankStatementEntry', bankStatementEntrySchema);
export default BankStatementEntry;


import mongoose from 'mongoose';

const bankStatementSchema = new mongoose.Schema(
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
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    statementFromDate: {
      type: Date,
      default: null,
    },
    statementToDate: {
      type: Date,
      default: null,
    },
    openingBalance: {
      type: Number,
      default: null,
    },
    closingBalance: {
      type: Number,
      default: null,
    },
    totalRows: {
      type: Number,
      default: 0,
      min: 0,
    },
    reconciledRows: {
      type: Number,
      default: 0,
      min: 0,
    },
    unreconciledRows: {
      type: Number,
      default: 0,
      min: 0,
    },
    importedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    importedAt: {
      type: Date,
      default: Date.now,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  }
);

bankStatementSchema.index({ company: 1, bankLedger: 1, createdAt: -1 });

const BankStatement = mongoose.model('BankStatement', bankStatementSchema);
export default BankStatement;


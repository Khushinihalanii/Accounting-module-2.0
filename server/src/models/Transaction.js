import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    date: {
      type: Date,
      required: [true, 'Transaction date is required'],
      default: Date.now,
    },
    type: {
      type: String,
      enum: ['journal', 'payment', 'receipt', 'sales', 'purchase', 'contra'],
      default: 'journal',
    },
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['posted', 'draft', 'cancelled'],
      default: 'posted',
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for fast lookup of last entry date
transactionSchema.index({ company: 1, status: 1, date: -1 });
transactionSchema.index({ company: 1, branch: 1, status: 1, date: -1 });

const Transaction = mongoose.model('Transaction', transactionSchema);
export default Transaction;

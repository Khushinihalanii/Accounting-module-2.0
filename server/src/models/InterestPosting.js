import mongoose from 'mongoose';

const interestPostingSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    partyLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Party ledger reference is required'],
      index: true,
    },
    interestRule: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InterestRule',
      default: null,
    },
    interestType: {
      type: String,
      enum: ['receivable', 'payable'],
      required: true,
      index: true,
    },
    billReference: {
      type: String,
      required: [true, 'Bill reference is required'],
      trim: true,
      index: true,
    },
    billDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    sourceVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
    },
    // The accounting voucher created (Debit Note / Credit Note / Journal)
    voucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      required: [true, 'Generated voucher reference is required'],
      index: true,
    },
    interestLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Interest ledger reference is required'],
    },
    principalAmount: {
      type: Number,
      required: true,
      min: [0, 'Principal cannot be negative'],
    },
    rate: {
      type: Number,
      required: true,
    },
    ratePeriod: {
      type: String,
      enum: ['yearly', 'monthly', 'daily'],
      default: 'yearly',
    },
    fromDate: {
      type: Date,
      required: true,
    },
    toDate: {
      type: Date,
      required: true,
    },
    overdueDays: {
      type: Number,
      required: true,
      min: [0, 'Overdue days cannot be negative'],
    },
    interestAmount: {
      type: Number,
      required: true,
      min: [0, 'Interest amount cannot be negative'],
    },
    status: {
      type: String,
      enum: ['posted', 'reversed'],
      default: 'posted',
      index: true,
    },
    postedAt: {
      type: Date,
      default: Date.now,
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    narration: {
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

// Compound indexes for fast audit lookup & duplicate prevention
interestPostingSchema.index({ company: 1, partyLedger: 1, billReference: 1, status: 1 });
interestPostingSchema.index({ company: 1, voucher: 1 });
interestPostingSchema.index({ company: 1, postedAt: -1 });

const InterestPosting = mongoose.model('InterestPosting', interestPostingSchema);
export default InterestPosting;


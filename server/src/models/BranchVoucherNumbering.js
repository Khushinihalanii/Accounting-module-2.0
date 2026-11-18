import mongoose from 'mongoose';
import { NUMBERING_METHODS, RESTART_PERIODICITIES } from './VoucherType.js';

const branchVoucherNumberingSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Parent company reference is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch reference is required'],
      index: true,
    },
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      required: [true, 'Voucher type reference is required'],
      index: true,
    },
    prefix: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Prefix cannot exceed 20 characters'],
    },
    startingNumber: {
      type: Number,
      default: 1,
      min: [1, 'Starting number must be at least 1'],
    },
    currentNextNumber: {
      type: Number,
      default: 1,
      min: [1, 'Current next number must be at least 1'],
    },
    widthOfNumericalPart: {
      type: Number,
      default: 0,
      min: [0, 'Width cannot be negative'],
      max: [10, 'Width cannot exceed 10'],
    },
    prefillWithZero: {
      type: Boolean,
      default: false,
    },
    suffix: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Suffix cannot exceed 20 characters'],
    },
    restartPeriodicity: {
      type: String,
      enum: {
        values: RESTART_PERIODICITIES,
        message: 'Invalid restart periodicity: {VALUE}',
      },
      default: 'Yearly',
    },
    numberingMethod: {
      type: String,
      enum: {
        values: NUMBERING_METHODS,
        message: 'Invalid numbering method: {VALUE}',
      },
      default: 'Automatic',
    },
    preventDuplicates: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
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
  },
  {
    timestamps: true,
  }
);

// Unique numbering configuration per company + branch + voucher type
branchVoucherNumberingSchema.index(
  { company: 1, branch: 1, voucherType: 1 },
  { unique: true }
);

const BranchVoucherNumbering = mongoose.model('BranchVoucherNumbering', branchVoucherNumberingSchema);
export default BranchVoucherNumbering;

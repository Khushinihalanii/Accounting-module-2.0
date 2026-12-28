import mongoose from 'mongoose';
import { STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';

function maskTail(value, visible = 4) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.length <= visible) return 'X'.repeat(s.length);
  return 'X'.repeat(s.length - visible) + s.slice(-visible);
}

const sundryDebtorSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },

    // Step 1 – Account & Personal Details
    accountType: {
      type: String,
      trim: true,
      default: 'Sundry Debtor',
    },
    accountCode: {
      type: String,
      required: [true, 'Account Code is required'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    accountName: {
      type: String,
      required: [true, 'Account Name is required'],
      trim: true,
      maxlength: 150,
    },
    fatherName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 150,
    },
    husbandName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 150,
    },
    dateOfBirth: {
      type: Date,
      default: null,
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 10,
    },
    aadhaarNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 12,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 15,
    },

    // Step 2 – Address Details
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
      maxlength: 80,
    },
    state: {
      type: String,
      trim: true,
      default: '',
      maxlength: 100,
    },
    district: {
      type: String,
      trim: true,
      default: '',
      maxlength: 100,
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: 12,
    },

    // Step 3 – Contact Details
    contactPerson: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
      maxlength: 15,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 150,
    },

    // Step 4 – Bank Details
    bankAccountName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 150,
    },
    bankAccountNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 40,
    },
    bankIfscCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 15,
    },
    bankBranch: {
      type: String,
      trim: true,
      default: '',
      maxlength: 150,
    },

    // Step 5 – Accounting & Tax Details
    tdsApplicable: {
      type: Boolean,
      default: false,
    },
    tdsConfigurationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    generalLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    billAllocationMethod: {
      type: String,
      enum: [...STORED_BILL_ALLOCATION_VALUES, ''],
      default: '',
    },

    // Status & Audit
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
      index: true,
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
    collection: 'sundry_debtor_profiles',
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

sundryDebtorSchema.virtual('maskedPan').get(function () {
  return maskTail(this.pan, 4);
});
sundryDebtorSchema.virtual('maskedAadhaar').get(function () {
  return maskTail(this.aadhaarNumber, 4);
});
sundryDebtorSchema.virtual('maskedBankAccountNumber').get(function () {
  return maskTail(this.bankAccountNumber, 4);
});

sundryDebtorSchema.index({ companyId: 1, accountCode: 1 }, { unique: true });
sundryDebtorSchema.index({ companyId: 1, accountName: 1 });
sundryDebtorSchema.index(
  { companyId: 1, pan: 1 },
  { unique: true, partialFilterExpression: { pan: { $type: 'string', $gt: '' } } }
);
sundryDebtorSchema.index(
  { companyId: 1, aadhaarNumber: 1 },
  { unique: true, partialFilterExpression: { aadhaarNumber: { $type: 'string', $gt: '' } } }
);
sundryDebtorSchema.index(
  { companyId: 1, gstin: 1 },
  { unique: true, partialFilterExpression: { gstin: { $type: 'string', $gt: '' } } }
);
sundryDebtorSchema.index(
  { companyId: 1, mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: 'string', $gt: '' } } }
);

export const SundryDebtorProfile = mongoose.model('SundryDebtorProfile', sundryDebtorSchema);
export default SundryDebtorProfile;

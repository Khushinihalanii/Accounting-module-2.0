import mongoose from 'mongoose';
import { STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';
import {
  ACCOUNT_TYPES,
  GST_TYPES,
  MSME_STATUSES,
  CREDITOR_PARTY_TYPES,
  CREDITOR_ACCOUNT_SUB_TYPES,
  CREDITOR_PROFILE_MAPPINGS,
} from '../config/erpDropdowns.js';

function maskTail(value, visible = 4) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.length <= visible) return 'X'.repeat(s.length);
  return 'X'.repeat(s.length - visible) + s.slice(-visible);
}

const sundryCreditorSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },

    // Step 1 – Account & Statutory Details
    accountType: {
      type: String,
      trim: true,
      default: ACCOUNT_TYPES.CREDITOR,
    },
    partyType: {
      type: String,
      enum: CREDITOR_PARTY_TYPES,
      required: [true, 'Party Type is required'],
    },
    accountSubType: {
      type: String,
      enum: CREDITOR_ACCOUNT_SUB_TYPES,
      required: [true, 'Account Sub Type is required'],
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
    fatherName: { type: String, trim: true, default: '', maxlength: 150 },
    husbandName: { type: String, trim: true, default: '', maxlength: 150 },
    dateOfBirth: { type: Date, default: null },
    pan: {
      type: String,
      required: [true, 'PAN Number is required'],
      trim: true,
      uppercase: true,
      maxlength: 10,
    },
    aadhaarNumber: { type: String, trim: true, default: '', maxlength: 12 },

    // Step 2 – Tax & MSME Details
    gstType: {
      type: String,
      enum: GST_TYPES,
      required: [true, 'GST Type is required'],
    },
    gstin: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    msmeRegistered: { type: Boolean, default: false },
    msmeStatus: {
      type: String,
      enum: [...MSME_STATUSES, ''],
      default: '',
    },
    msmeUdyamNumber: { type: String, trim: true, uppercase: true, default: '', maxlength: 30 },

    // Step 3 – Address & Contact Details
    address: { type: String, required: [true, 'Address is required'], trim: true, maxlength: 300 },
    country: { type: String, trim: true, default: 'India', maxlength: 80 },
    state: { type: String, required: [true, 'State Name is required'], trim: true, maxlength: 100 },
    district: { type: String, required: [true, 'District Name is required'], trim: true, maxlength: 100 },
    pinCode: { type: String, required: [true, 'PIN Code is required'], trim: true, maxlength: 12 },
    contactPerson: { type: String, trim: true, default: '', maxlength: 120 },
    mobile: { type: String, required: [true, 'Mobile Number is required'], trim: true, maxlength: 15 },
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 150 },

    // Step 4 – Bank Details
    bankAccountName: { type: String, required: [true, 'Bank Account Name is required'], trim: true, maxlength: 150 },
    bankAccountNumber: { type: String, required: [true, 'Bank Account Number is required'], trim: true, maxlength: 40 },
    bankIfscCode: { type: String, required: [true, 'Bank IFSC Code is required'], trim: true, uppercase: true, maxlength: 15 },
    bankBranch: { type: String, trim: true, default: '', maxlength: 150 },

    // Step 5 – Accounting & Tax Details
    tdsApplicable: { type: Boolean, default: false },
    tdsConfigurationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
    },
    tdsSection: { type: String, trim: true, default: '', maxlength: 120 },
    profileMapping: {
      type: String,
      enum: CREDITOR_PROFILE_MAPPINGS,
      required: [true, 'Profile Mapping is required'],
    },
    generalLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'General Ledger is required'],
      index: true,
    },
    billAllocationMethod: {
      type: String,
      enum: [...STORED_BILL_ALLOCATION_VALUES],
      required: [true, 'Bill Allocation Method is required'],
    },

    // Status & Audit
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'sundry_creditor_profiles',
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

sundryCreditorSchema.virtual('maskedPan').get(function () {
  return maskTail(this.pan, 4);
});
sundryCreditorSchema.virtual('maskedAadhaar').get(function () {
  return maskTail(this.aadhaarNumber, 4);
});
sundryCreditorSchema.virtual('maskedBankAccountNumber').get(function () {
  return maskTail(this.bankAccountNumber, 4);
});

sundryCreditorSchema.index({ companyId: 1, accountCode: 1 }, { unique: true });
sundryCreditorSchema.index({ companyId: 1, accountName: 1 });
sundryCreditorSchema.index({ companyId: 1, pan: 1 }, { unique: true });
sundryCreditorSchema.index(
  { companyId: 1, aadhaarNumber: 1 },
  { unique: true, partialFilterExpression: { aadhaarNumber: { $type: 'string', $gt: '' } } }
);
sundryCreditorSchema.index(
  { companyId: 1, gstin: 1 },
  { unique: true, partialFilterExpression: { gstin: { $type: 'string', $gt: '' } } }
);
sundryCreditorSchema.index({ companyId: 1, mobile: 1 }, { unique: true });

export const SundryCreditorProfile = mongoose.model('SundryCreditorProfile', sundryCreditorSchema);
export default SundryCreditorProfile;

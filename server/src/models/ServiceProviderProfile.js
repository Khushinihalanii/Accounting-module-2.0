import mongoose from 'mongoose';
import { STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';

const nomineeSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '', maxlength: 150 },
    relationship: { type: String, trim: true, default: '', maxlength: 80 },
    aadhaarNumber: { type: String, trim: true, default: '', maxlength: 20 },
    bankAccountName: { type: String, trim: true, default: '', maxlength: 150 },
    bankAccountNumber: { type: String, trim: true, default: '', maxlength: 40 },
    bankIfscCode: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    bankBranch: { type: String, trim: true, default: '', maxlength: 150 },
    mobile: { type: String, trim: true, default: '', maxlength: 20 },
  },
  { _id: false }
);

const serviceProviderSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    // Step 1 – Account & Service Provider Information
    accountType: {
      type: String,
      trim: true,
      default: 'Service Provider',
    },
    accountSubType: {
      type: String,
      trim: true,
      default: 'Individual Service Provider',
      maxlength: 100,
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
    serviceProviderName: {
      type: String,
      required: [true, 'Service Provider Name is required'],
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
    dateOfJoining: {
      type: Date,
      default: null,
    },
    spoCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 40,
    },

    // Step 2 – FPO & Village Details
    fpoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      default: null,
      index: true,
    },
    fpoName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 200,
    },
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
    villageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VillageMaster',
      default: null,
      index: true,
    },
    villageCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 40,
    },
    villageName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 150,
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: 15,
    },

    // Step 3 – Contact & Identity Details
    mobile: {
      type: String,
      trim: true,
      default: '',
      maxlength: 20,
    },
    officialEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 150,
    },
    personalEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: 150,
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
      maxlength: 20,
    },

    // Step 4 – Bank Details
    bankName: {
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

    // Step 5 – Nominee Details
    nomineeDetails: {
      type: nomineeSchema,
      default: () => ({}),
    },

    // Step 6 – Placement & Accounting Details
    membersAssigned: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalPlacementCapacity: {
      type: Number,
      default: 0,
      min: 0,
    },
    tdsApplicable: {
      type: Boolean,
      default: false,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },
    billAllocationMethod: {
      type: String,
      enum: [...STORED_BILL_ALLOCATION_VALUES, ''],
      default: '',
    },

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
    collection: 'service_provider_profiles',
    timestamps: true,
  }
);

serviceProviderSchema.index({ companyId: 1, accountCode: 1 }, { name: 'uniq_sp_company_account_code', unique: true });
serviceProviderSchema.index(
  { companyId: 1, spoCode: 1 },
  { name: 'uniq_sp_company_spo_code', unique: true, partialFilterExpression: { spoCode: { $gt: '' } } }
);
serviceProviderSchema.index(
  { companyId: 1, pan: 1 },
  { name: 'uniq_sp_company_pan', unique: true, partialFilterExpression: { pan: { $gt: '' } } }
);
serviceProviderSchema.index(
  { companyId: 1, aadhaarNumber: 1 },
  { name: 'uniq_sp_company_aadhaar', unique: true, partialFilterExpression: { aadhaarNumber: { $gt: '' } } }
);
serviceProviderSchema.index(
  { companyId: 1, mobile: 1 },
  { name: 'uniq_sp_company_mobile', unique: true, partialFilterExpression: { mobile: { $gt: '' } } }
);

serviceProviderSchema.virtual('maskedPan').get(function () {
  if (!this.pan || this.pan.length !== 10) return this.pan || '';
  return `${this.pan.slice(0, 2)}••••••${this.pan.slice(8)}`;
});
serviceProviderSchema.virtual('maskedAadhaar').get(function () {
  if (!this.aadhaarNumber || this.aadhaarNumber.length < 4) return this.aadhaarNumber || '';
  return `••••••••${this.aadhaarNumber.slice(-4)}`;
});
serviceProviderSchema.virtual('maskedBankAccountNumber').get(function () {
  if (!this.bankAccountNumber || this.bankAccountNumber.length < 4) return this.bankAccountNumber || '';
  return `•••• •••• ${this.bankAccountNumber.slice(-4)}`;
});
serviceProviderSchema.virtual('maskedNomineeAadhaar').get(function () {
  const n = this.nomineeDetails?.aadhaarNumber || '';
  return n.length < 4 ? n : `••••••••${n.slice(-4)}`;
});
serviceProviderSchema.virtual('maskedNomineeBankAccountNumber').get(function () {
  const n = this.nomineeDetails?.bankAccountNumber || '';
  return n.length < 4 ? n : `•••• •••• ${n.slice(-4)}`;
});

serviceProviderSchema.set('toJSON', { virtuals: true });
serviceProviderSchema.set('toObject', { virtuals: true });

const ServiceProviderProfile =
  mongoose.models.ServiceProviderProfile || mongoose.model('ServiceProviderProfile', serviceProviderSchema);
export default ServiceProviderProfile;

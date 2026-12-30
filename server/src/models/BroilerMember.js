import mongoose from 'mongoose';
import {
  isValidBankAccountName,
  isValidBankAccountNumber,
  isValidBankName,
  BANK_ERROR_MESSAGES,
} from '../utils/bankValidation.js';

function maskTail(value, visible = 4) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.length <= visible) return 'X'.repeat(s.length);
  return 'X'.repeat(s.length - visible) + s.slice(-visible);
}

export const FARM_TYPES = ['Own', 'Leased', 'Family', 'Partnership', 'Other'];
export const ID_CARD_TYPES = ['Driving License', 'Voter ID', 'Passport', 'Ration Card', 'Aadhaar', 'PAN', 'Other'];
export const BIRDS_REARED_BY_OPTIONS = ['Caretaker', 'Other'];

const nomineeSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '', maxlength: 150 },
    relationship: { type: String, trim: true, default: '', maxlength: 80 },
    aadhaarNumber: { type: String, trim: true, default: '', maxlength: 12 },
    bankAccountName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
      validate: { validator: (v) => !v || isValidBankAccountName(v), message: BANK_ERROR_MESSAGES.accountHolderNameInvalid },
    },
    bankAccountNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 40,
      validate: { validator: (v) => !v || isValidBankAccountNumber(v), message: BANK_ERROR_MESSAGES.accountNumberInvalid },
    },
    bankIfscCode: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    bankBranch: { type: String, trim: true, default: '', maxlength: 150 },
    mobile: { type: String, trim: true, default: '', maxlength: 15 },
  },
  { _id: false }
);

const caretakerDetailsSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '', maxlength: 150 },
    relation: { type: String, trim: true, default: '', maxlength: 80 },
    mobile: { type: String, trim: true, default: '', maxlength: 15 },
    address: { type: String, trim: true, default: '', maxlength: 300 },
    notes: { type: String, trim: true, default: '', maxlength: 500 },
  },
  { _id: false }
);

const broilerMemberSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    fpoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fpo', required: true, index: true },
    villageId: { type: mongoose.Schema.Types.ObjectId, ref: 'VillageMaster', required: true, index: true },
    shgId: { type: mongoose.Schema.Types.ObjectId, ref: 'BroilerShg', default: null, index: true },
    supervisorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },

    // Part 2 – Account Information
    accountType: { type: String, trim: true, default: 'Member / Didi' },
    memberCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    memberName: { type: String, required: true, trim: true, maxlength: 150 },
    fatherName: { type: String, trim: true, default: '', maxlength: 150 },
    husbandName: { type: String, trim: true, default: '', maxlength: 150 },
    dob: { type: Date, default: null },

    // Part 3 – Membership Information
    dateOfMembership: { type: Date, default: null },
    agreementSigned: { type: Boolean, default: false },
    lastBirdsRearingDate: { type: Date, default: null },

    // Part 4 – Address Information (FPO & Village already referenced above)
    address: { type: String, trim: true, default: '', maxlength: 300 },
    country: { type: String, trim: true, default: 'India', maxlength: 80 },
    state: { type: String, trim: true, default: '', maxlength: 100 },
    district: { type: String, trim: true, default: '', maxlength: 100 },
    pinCode: { type: String, trim: true, default: '', maxlength: 12 },

    // Part 6 – Contact & KYC Information
    mobile: { type: String, required: true, trim: true, maxlength: 15 },
    officialEmail: { type: String, trim: true, lowercase: true, default: '', maxlength: 150 },
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 150 }, // Personal Email
    pan: { type: String, trim: true, uppercase: true, default: '', maxlength: 10 },
    aadhaarNumber: { type: String, trim: true, default: '', maxlength: 12 },
    kycStatus: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Pending', index: true },

    // Part 7 – Director Information (no separate Director Profile created)
    isDirector: { type: Boolean, default: false },
    dinNumber: { type: String, trim: true, default: '', maxlength: 8 },

    // Part 8 – Birds Rearing Information
    birdsRearedBy: { type: String, enum: [...BIRDS_REARED_BY_OPTIONS, ''], default: '' },
    caretakerDetails: { type: caretakerDetailsSchema, default: () => ({}) },

    // Featz Soft Farm Master – General & Farm Info
    farmType: { type: String, enum: [...FARM_TYPES, ''], default: 'Own' },
    farmCapacitySqFt: { type: Number, min: [0, 'Farm capacity cannot be negative'], default: 0 },
    waterTanks: { type: Number, min: [0, 'Water tank count cannot be negative'], default: 0 },
    farmStatus: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
    idCardType: { type: String, enum: [...ID_CARD_TYPES, ''], default: '' },
    idCardNumber: { type: String, trim: true, uppercase: true, default: '', maxlength: 50 },
    latitude: { type: Number, min: [-90, 'Latitude must be between -90 and 90'], max: [90, 'Latitude must be between -90 and 90'], default: null },
    longitude: { type: Number, min: [-180, 'Longitude must be between -180 and 180'], max: [180, 'Longitude must be between -180 and 180'], default: null },
    locationAddress: { type: String, trim: true, default: '', maxlength: 300 },
    distanceFromBranchKm: { type: Number, min: [0, 'Distance cannot be negative'], default: null },

    // Part 9 – Bank / A/C Information
    bankAccountName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
      validate: { validator: (v) => !v || isValidBankAccountName(v), message: BANK_ERROR_MESSAGES.accountHolderNameInvalid },
    },
    bankAccountNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 40,
      validate: { validator: (v) => !v || isValidBankAccountNumber(v), message: BANK_ERROR_MESSAGES.accountNumberInvalid },
    },
    bankIfscCode: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    bankName: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
      validate: { validator: (v) => !v || isValidBankName(v), message: BANK_ERROR_MESSAGES.bankNameInvalid },
    },
    bankBranch: { type: String, trim: true, default: '', maxlength: 150 },

    // Part 10 & 11 – Separate Shed & Insurance Nominees
    shedNominee: { type: nomineeSchema, default: () => ({}) },
    insuranceNominee: { type: nomineeSchema, default: () => ({}) },

    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'broiler_members',
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

broilerMemberSchema.virtual('maskedPan').get(function () { return maskTail(this.pan, 4); });
broilerMemberSchema.virtual('maskedAadhaar').get(function () { return maskTail(this.aadhaarNumber, 4); });
broilerMemberSchema.virtual('maskedBankAccountNumber').get(function () { return maskTail(this.bankAccountNumber, 4); });
broilerMemberSchema.virtual('maskedShedNomineeAadhaar').get(function () { return maskTail(this.shedNominee?.aadhaarNumber, 4); });
broilerMemberSchema.virtual('maskedInsuranceNomineeAadhaar').get(function () { return maskTail(this.insuranceNominee?.aadhaarNumber, 4); });

broilerMemberSchema.index({ companyId: 1, memberCode: 1 }, { unique: true });
broilerMemberSchema.index({ companyId: 1, mobile: 1 }, { unique: true });
broilerMemberSchema.index({ companyId: 1, pan: 1 }, { unique: true, partialFilterExpression: { pan: { $type: 'string', $gt: '' } } });
broilerMemberSchema.index({ companyId: 1, aadhaarNumber: 1 }, { unique: true, partialFilterExpression: { aadhaarNumber: { $type: 'string', $gt: '' } } });

export const BroilerMember = mongoose.model('BroilerMember', broilerMemberSchema);
export default BroilerMember;

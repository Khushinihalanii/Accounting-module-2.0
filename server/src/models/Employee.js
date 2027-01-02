import mongoose from 'mongoose';
import { STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';

const familyDetailsSchema = new mongoose.Schema(
  {
    child1Name: { type: String, trim: true, default: '', maxlength: 120 },
    child2Name: { type: String, trim: true, default: '', maxlength: 120 },
    motherName: { type: String, trim: true, default: '', maxlength: 120 },
    fatherName: { type: String, trim: true, default: '', maxlength: 120 },
    familyContactNumber: { type: String, trim: true, default: '', maxlength: 20 },
  },
  { _id: false }
);

const nomineeDetailsSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '', maxlength: 150 },
    relationship: { type: String, trim: true, default: '', maxlength: 80 },
    aadhaarNumber: { type: String, trim: true, default: '', maxlength: 20 },
    mobile: { type: String, trim: true, default: '', maxlength: 20 },
    bankAccountName: { type: String, trim: true, default: '', maxlength: 150 },
    bankAccountNumber: { type: String, trim: true, default: '', maxlength: 40 },
    bankIfscCode: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    bankBranch: { type: String, trim: true, default: '', maxlength: 150 },
  },
  { _id: false }
);

const employeeSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    accountType: {
      type: String,
      trim: true,
      default: 'Employee',
    },
    employeeSubType: {
      type: String,
      trim: true,
      default: 'Employee',
    },
    accountingCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      index: true,
    },
    employeeCode: {
      type: String,
      required: [true, 'Employee Code is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    fullName: {
      type: String,
      required: [true, 'Employee Full Name is required'],
      trim: true,
    },
    fatherOrSpouseName: {
      type: String,
      trim: true,
      default: '',
    },
    officialEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    personalEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
    },
    photoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Non-Binary', 'Prefer not to say', 'Other', ''],
      default: '',
    },
    dateOfBirth: {
      type: Date,
      default: null,
    },
    maritalStatus: {
      type: String,
      enum: ['Single', 'Married', 'Widowed', 'Divorced', 'Separated', ''],
      default: '',
    },
    marriageAnniversary: {
      type: Date,
      default: null,
    },
    familyDetails: {
      type: familyDetailsSchema,
      default: () => ({}),
    },
    department: {
      type: String,
      trim: true,
      default: 'General',
      index: true,
    },
    designation: {
      type: String,
      trim: true,
      default: 'Staff',
    },
    reportingManagerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
    },
    joiningDate: {
      type: Date,
      default: Date.now,
    },
    dateOfAppointment: {
      type: Date,
      default: null,
    },
    dateOfLeaving: {
      type: Date,
      default: null,
    },
    dateOfTransfer: {
      type: Date,
      default: null,
    },
    dateOfRejoining: {
      type: Date,
      default: null,
    },
    employmentType: {
      type: String,
      enum: ['Full-time', 'Part-time', 'Contract', 'Intern'],
      default: 'Full-time',
    },
    employmentStatus: {
      type: String,
      enum: ['Active', 'Probation', 'Suspended', 'Resigned', 'Terminated'],
      default: 'Active',
      index: true,
    },
    workLocation: {
      type: String,
      enum: ['Office', 'Remote', 'Hybrid', 'Site / Field'],
      default: 'Office',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    permanentAddress: {
      type: String,
      trim: true,
      default: '',
    },
    communicationAddress: {
      type: String,
      trim: true,
      default: '',
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    district: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    pincode: {
      type: String,
      trim: true,
      default: '',
    },
    emergencyContactName: {
      type: String,
      trim: true,
      default: '',
    },
    emergencyContactNumber: {
      type: String,
      trim: true,
      default: '',
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    aadhaarNumber: {
      type: String,
      trim: true,
      default: '',
    },
    uan: {
      type: String,
      trim: true,
      default: '',
    },
    pfNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    esicNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    dinNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    bankName: {
      type: String,
      trim: true,
      default: '',
    },
    bankAccountName: {
      type: String,
      trim: true,
      default: '',
    },
    bankAccountNumber: {
      type: String,
      trim: true,
      default: '',
    },
    bankIfscCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    bankBranch: {
      type: String,
      trim: true,
      default: '',
    },
    nomineeDetails: {
      type: nomineeDetailsSchema,
      default: () => ({}),
    },
    personalAccidentalPolicy: {
      type: String,
      trim: true,
      default: '',
    },
    familyMedicalInsurancePolicy: {
      type: String,
      trim: true,
      default: '',
    },
    tdsApplicable: {
      type: Boolean,
      default: false,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
    },
    billAllocationMethod: {
      type: String,
      enum: [...STORED_BILL_ALLOCATION_VALUES, ''],
      default: '',
    },
    salaryPayableLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    costCentreId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    financialProfileStatus: {
      type: String,
      enum: ['Pending', 'Configured', 'Not Applicable'],
      default: 'Pending',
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

// Compound Unique Index: One Employee Code per company
employeeSchema.index({ companyId: 1, employeeCode: 1 }, { unique: true });

// Partial unique indexes for company-wise uniqueness without blocking legacy empty records
employeeSchema.index(
  { companyId: 1, accountingCode: 1 },
  { name: 'uniq_emp_company_accounting_code', unique: true, partialFilterExpression: { accountingCode: { $gt: '' } } }
);
employeeSchema.index(
  { companyId: 1, pan: 1 },
  { name: 'uniq_emp_company_pan', unique: true, partialFilterExpression: { pan: { $gt: '' } } }
);
employeeSchema.index(
  { companyId: 1, aadhaarNumber: 1 },
  { name: 'uniq_emp_company_aadhaar', unique: true, partialFilterExpression: { aadhaarNumber: { $gt: '' } } }
);
employeeSchema.index(
  { companyId: 1, uan: 1 },
  { name: 'uniq_emp_company_uan', unique: true, partialFilterExpression: { uan: { $gt: '' } } }
);
employeeSchema.index(
  { companyId: 1, officialEmail: 1 },
  { name: 'uniq_emp_company_official_email', unique: true, partialFilterExpression: { officialEmail: { $gt: '' } } }
);
employeeSchema.index(
  { companyId: 1, mobile: 1 },
  { name: 'uniq_emp_company_mobile', unique: true, partialFilterExpression: { mobile: { $gt: '' } } }
);

// Text Search Index on relevant fields
employeeSchema.index({
  fullName: 'text',
  employeeCode: 'text',
  accountingCode: 'text',
  officialEmail: 'text',
  personalEmail: 'text',
  mobile: 'text',
  department: 'text',
  designation: 'text',
});

// Alias virtual `code` for compatibility with unit-wise code helpers
employeeSchema.virtual('code').get(function () {
  return this.employeeCode || '';
});

// Computed tenure in years (supports joining, leaving, and re-joining dates safely)
employeeSchema.virtual('yearsWorked').get(function () {
  if (!this.joiningDate) return 0;
  const join = new Date(this.joiningDate);
  if (Number.isNaN(join.getTime())) return 0;

  const leave = this.dateOfLeaving ? new Date(this.dateOfLeaving) : null;
  const rejoin = this.dateOfRejoining ? new Date(this.dateOfRejoining) : null;
  const now = new Date();
  const msPerYear = 365.25 * 24 * 60 * 60 * 1000;

  let totalMs = 0;
  if (rejoin && !Number.isNaN(rejoin.getTime())) {
    if (leave && !Number.isNaN(leave.getTime()) && leave > join && rejoin >= leave) {
      totalMs += leave.getTime() - join.getTime();
    }
    if (now > rejoin) {
      totalMs += now.getTime() - rejoin.getTime();
    }
  } else {
    const end = leave && !Number.isNaN(leave.getTime()) ? leave : now;
    if (end > join) {
      totalMs = end.getTime() - join.getTime();
    }
  }

  return Number((totalMs / msPerYear).toFixed(2));
});

// Helper virtuals for masked sensitive identifiers
employeeSchema.virtual('maskedPan').get(function () {
  if (!this.pan || this.pan.length !== 10) return this.pan || '';
  return `${this.pan.slice(0, 2)}••••••${this.pan.slice(8)}`;
});

employeeSchema.virtual('maskedAadhaar').get(function () {
  if (!this.aadhaarNumber || this.aadhaarNumber.length < 4) return this.aadhaarNumber || '';
  return `••••••••${this.aadhaarNumber.slice(-4)}`;
});

employeeSchema.virtual('maskedUan').get(function () {
  if (!this.uan || this.uan.length < 6) return this.uan || '';
  return `••••••••${this.uan.slice(-4)}`;
});

employeeSchema.virtual('maskedPfNumber').get(function () {
  if (!this.pfNumber || this.pfNumber.length < 5) return this.pfNumber || '';
  return `••••••${this.pfNumber.slice(-4)}`;
});

employeeSchema.virtual('maskedEsicNumber').get(function () {
  if (!this.esicNumber || this.esicNumber.length < 4) return this.esicNumber || '';
  return `••••••••${this.esicNumber.slice(-4)}`;
});

employeeSchema.virtual('maskedBankAccountNumber').get(function () {
  if (!this.bankAccountNumber || this.bankAccountNumber.length < 4) return this.bankAccountNumber || '';
  return `•••• •••• ${this.bankAccountNumber.slice(-4)}`;
});

employeeSchema.virtual('maskedBankIfscCode').get(function () {
  if (!this.bankIfscCode || this.bankIfscCode.length < 5) return this.bankIfscCode || '';
  return `${this.bankIfscCode.slice(0, 4)}••••${this.bankIfscCode.slice(-3)}`;
});

employeeSchema.virtual('maskedNomineeAadhaar').get(function () {
  const num = this.nomineeDetails?.aadhaarNumber || '';
  if (!num || num.length < 4) return num;
  return `••••••••${num.slice(-4)}`;
});

employeeSchema.virtual('maskedNomineeBankAccountNumber').get(function () {
  const num = this.nomineeDetails?.bankAccountNumber || '';
  if (!num || num.length < 4) return num;
  return `•••• •••• ${num.slice(-4)}`;
});

employeeSchema.set('toJSON', { virtuals: true });
employeeSchema.set('toObject', { virtuals: true });

const Employee = mongoose.model('Employee', employeeSchema);
export default Employee;

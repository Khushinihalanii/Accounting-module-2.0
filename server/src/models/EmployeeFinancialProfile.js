import mongoose from 'mongoose';

const employeeFinancialProfileSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Employee reference is required'],
      index: true,
    },
    profileCode: {
      type: String,
      required: [true, 'Profile Code is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    salaryType: {
      type: String,
      enum: ['Monthly', 'Annual'],
      default: 'Monthly',
    },
    ctc: {
      type: Number,
      default: 0,
      min: [0, 'Annual CTC cannot be negative'],
    },
    basicSalary: {
      type: Number,
      default: 0,
      min: [0, 'Basic Salary cannot be negative'],
    },
    hra: {
      type: Number,
      default: 0,
      min: [0, 'HRA cannot be negative'],
    },
    da: {
      type: Number,
      default: 0,
      min: [0, 'DA cannot be negative'],
    },
    otherAllowances: {
      type: Number,
      default: 0,
      min: [0, 'Other Allowances cannot be negative'],
    },
    grossSalary: {
      type: Number,
      default: 0,
      min: [0, 'Gross Salary cannot be negative'],
    },
    pfDeduction: {
      type: Number,
      default: 0,
      min: [0, 'PF Deduction cannot be negative'],
    },
    professionalTax: {
      type: Number,
      default: 0,
      min: [0, 'Professional Tax cannot be negative'],
    },
    tdsDeduction: {
      type: Number,
      default: 0,
      min: [0, 'TDS Deduction cannot be negative'],
    },
    otherDeductions: {
      type: Number,
      default: 0,
      min: [0, 'Other Deductions cannot be negative'],
    },
    totalDeductions: {
      type: Number,
      default: 0,
      min: [0, 'Total Deductions cannot be negative'],
    },
    netSalary: {
      type: Number,
      default: 0,
      min: [0, 'Net Salary cannot be negative'],
    },
    effectiveFrom: {
      type: Date,
      required: [true, 'Effective From date is required'],
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
    bankName: {
      type: String,
      trim: true,
      default: '',
    },
    accountHolderName: {
      type: String,
      trim: true,
      default: '',
    },
    accountNumber: {
      type: String,
      trim: true,
      default: '',
    },
    ifscCode: {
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
    paymentMode: {
      type: String,
      enum: ['Bank Transfer', 'NEFT / RTGS', 'Cheque', 'UPI', 'Cash'],
      default: 'Bank Transfer',
    },
    salaryPayableLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    staffAdvanceLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    staffLoanLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    reimbursementPayableLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    costCentreId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: 'Monthly 1st',
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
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

// Indexes
employeeFinancialProfileSchema.index({ companyId: 1, profileCode: 1 }, { unique: true });
employeeFinancialProfileSchema.index({ companyId: 1, employeeId: 1, status: 1 });

// Helper virtual for masked account number
employeeFinancialProfileSchema.virtual('maskedAccountNumber').get(function () {
  if (!this.accountNumber || this.accountNumber.length < 4) return this.accountNumber || '';
  const lastFour = this.accountNumber.slice(-4);
  return `•••• •••• ${lastFour}`;
});

// Helper virtual for masked IFSC
employeeFinancialProfileSchema.virtual('maskedIfscCode').get(function () {
  if (!this.ifscCode || this.ifscCode.length < 5) return this.ifscCode || '';
  return `${this.ifscCode.slice(0, 4)}••••${this.ifscCode.slice(-3)}`;
});

employeeFinancialProfileSchema.set('toJSON', { virtuals: true });
employeeFinancialProfileSchema.set('toObject', { virtuals: true });

const EmployeeFinancialProfile = mongoose.model(
  'EmployeeFinancialProfile',
  employeeFinancialProfileSchema
);
export default EmployeeFinancialProfile;

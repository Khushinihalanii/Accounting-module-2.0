import mongoose from 'mongoose';
import { STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';
import {
  isValidBankAccountName,
  isValidBankAccountNumber,
  isValidBankName,
  BANK_ERROR_MESSAGES,
} from '../utils/bankValidation.js';

const vendorSchema = new mongoose.Schema(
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
    vendorCode: {
      type: String,
      required: [true, 'Vendor code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Vendor code cannot exceed 30 characters'],
    },
    vendorName: {
      type: String,
      required: [true, 'Vendor name is required'],
      trim: true,
      maxlength: [150, 'Vendor name cannot exceed 150 characters'],
    },
    legalName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Legal name cannot exceed 150 characters'],
    },
    vendorType: {
      type: String,
      enum: [
        'Regular',
        'Composition',
        'Registered',
        'Unregistered',
        'Import/Overseas',
        'Service Provider',
        'Contractor',
        'Government',
        'Other',
      ],
      default: 'Regular',
      index: true,
    },
    partyRole: {
      type: String,
      enum: ['Supplier', 'Customer', 'Both'],
      default: 'Supplier',
      index: true,
    },
    contactPerson: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Contact person name cannot exceed 100 characters'],
    },

    // Contact Details
    mobile: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Mobile number cannot exceed 20 characters'],
    },
    alternateMobile: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Alternate mobile number cannot exceed 20 characters'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: [120, 'Email cannot exceed 120 characters'],
    },
    website: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Website URL cannot exceed 150 characters'],
    },

    // Address Details
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: [250, 'Address cannot exceed 250 characters'],
    },
    addressLine2: {
      type: String,
      trim: true,
      default: '',
      maxlength: [250, 'Address line 2 cannot exceed 250 characters'],
    },
    city: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'City cannot exceed 100 characters'],
    },
    state: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'State cannot exceed 100 characters'],
    },
    stateCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [10, 'State code cannot exceed 10 characters'],
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [15, 'Pin code cannot exceed 15 characters'],
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
      maxlength: [60, 'Country name cannot exceed 60 characters'],
    },

    // Statutory & Tax Compliance
    gstRegistrationType: {
      type: String,
      enum: ['Regular', 'Composition', 'Consumer', 'Unregistered', 'Overseas', 'Unknown'],
      default: 'Unregistered',
      index: true,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [15, 'GSTIN cannot exceed 15 characters'],
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [10, 'PAN cannot exceed 10 characters'],
    },
    tdsApplicable: {
      type: Boolean,
      default: false,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
      maxlength: [30, 'TDS section cannot exceed 30 characters'],
    },
    tdsRate: {
      type: Number,
      default: 0,
      min: [0, 'TDS rate cannot be negative'],
      max: [100, 'TDS rate cannot exceed 100%'],
    },
    msmeType: {
      type: String,
      enum: ['Micro', 'Small', 'Medium', 'Not Applicable'],
      default: 'Not Applicable',
    },
    msmeUdyamNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [30, 'MSME Udyam Number cannot exceed 30 characters'],
    },

    // Accounting & Financial Linkage
    linkedLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    openingBalance: {
      type: Number,
      default: 0,
      min: [0, 'Opening balance cannot be negative'],
    },
    openingBalanceType: {
      type: String,
      enum: ['Dr', 'Cr'],
      default: 'Cr', // Creditors default to Credit balance
    },
    creditLimit: {
      type: Number,
      default: 0,
      min: [0, 'Credit limit cannot be negative'],
    },
    creditPeriod: {
      type: Number,
      default: 0,
      min: [0, 'Credit period cannot be negative'],
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Payment terms cannot exceed 200 characters'],
    },

    // Bank Details
    bankName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [120, 'Bank name cannot exceed 120 characters'],
      validate: {
        validator: (v) => !v || isValidBankName(v),
        message: BANK_ERROR_MESSAGES.bankNameInvalid,
      },
    },
    accountHolderName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [120, 'Account holder name cannot exceed 120 characters'],
      validate: {
        validator: (v) => !v || isValidBankAccountName(v),
        message: BANK_ERROR_MESSAGES.accountHolderNameInvalid,
      },
    },
    accountNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [40, 'Account number cannot exceed 40 characters'],
      validate: {
        validator: (v) => !v || isValidBankAccountNumber(v),
        message: BANK_ERROR_MESSAGES.accountNumberInvalid,
      },
    },
    ifscCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [20, 'IFSC code cannot exceed 20 characters'],
    },
    bankBranch: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Bank branch cannot exceed 100 characters'],
    },

    // Supplier Profile Extensions (backward-compatible defaults for legacy Vendor records)
    accountType: {
      type: String,
      trim: true,
      default: 'Supplier',
    },
    supplierCategory: {
      type: String,
      trim: true,
      default: 'Feed Supplier',
      maxlength: [100, 'Supplier category cannot exceed 100 characters'],
    },
    accountingCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      index: true,
    },
    fatherName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, "Father's name cannot exceed 150 characters"],
    },
    husbandName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, "Husband's name cannot exceed 150 characters"],
    },
    dateOfBirth: {
      type: Date,
      default: null,
    },
    aadhaarNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Aadhaar number cannot exceed 20 characters'],
    },
    msmeRegistered: {
      type: Boolean,
      default: false,
    },
    msmeStatus: {
      type: String,
      enum: ['Micro', 'Small', 'Medium', 'Not Applicable', ''],
      default: 'Not Applicable',
    },
    district: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'District cannot exceed 100 characters'],
    },
    mappedLedgerIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Ledger',
      },
    ],
    mappedStockCategoryIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ItemCategory',
      },
    ],
    mappedStockItemIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StockItem',
      },
    ],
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
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Remarks cannot exceed 500 characters'],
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

// Compound Index: Unique vendorCode per Company
vendorSchema.index(
  { companyId: 1, vendorCode: 1 },
  { unique: true }
);

// Case-insensitive Index for vendorName per Company
vendorSchema.index(
  { companyId: 1, vendorName: 1 },
  { collation: { locale: 'en', strength: 2 } }
);

// Fast search indexes
vendorSchema.index({ companyId: 1, status: 1 });
vendorSchema.index({ companyId: 1, vendorType: 1 });
vendorSchema.index({ companyId: 1, partyRole: 1 });
vendorSchema.index({ companyId: 1, branchId: 1 });
vendorSchema.index({ companyId: 1, gstin: 1 });
vendorSchema.index(
  { companyId: 1, accountingCode: 1 },
  {
    name: 'uniq_supplier_company_accounting_code',
    unique: true,
    partialFilterExpression: { accountingCode: { $gt: '' } },
  }
);
vendorSchema.index(
  { companyId: 1, pan: 1 },
  {
    name: 'uniq_supplier_company_pan',
    unique: true,
    partialFilterExpression: { pan: { $gt: '' } },
  }
);

vendorSchema.virtual('maskedPan').get(function () {
  if (!this.pan || this.pan.length !== 10) return this.pan || '';
  return `${this.pan.slice(0, 2)}••••••${this.pan.slice(8)}`;
});

vendorSchema.virtual('maskedAadhaar').get(function () {
  if (!this.aadhaarNumber || this.aadhaarNumber.length < 4) return this.aadhaarNumber || '';
  return `••••••••${this.aadhaarNumber.slice(-4)}`;
});

vendorSchema.virtual('maskedAccountNumber').get(function () {
  if (!this.accountNumber || this.accountNumber.length < 4) return this.accountNumber || '';
  return `•••• •••• ${this.accountNumber.slice(-4)}`;
});

vendorSchema.set('toJSON', { virtuals: true });
vendorSchema.set('toObject', { virtuals: true });

const Vendor = mongoose.model('Vendor', vendorSchema);
export default Vendor;

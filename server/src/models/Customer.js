import mongoose from 'mongoose';
import { STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';

const securityChequeSchema = new mongoose.Schema(
  {
    chequeNumber: { type: String, trim: true, default: '', maxlength: 40 },
    bankName: { type: String, trim: true, default: '', maxlength: 150 },
    branch: { type: String, trim: true, default: '', maxlength: 150 },
    chequeDate: { type: Date, default: null },
    amount: { type: Number, default: 0, min: [0, 'Cheque amount cannot be negative'] },
    status: {
      type: String,
      enum: ['Held', 'Deposited', 'Cleared', 'Returned', 'Cancelled'],
      default: 'Held',
    },
  },
  { _id: true }
);

const customerSchema = new mongoose.Schema(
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
    customerCode: {
      type: String,
      required: [true, 'Customer code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Customer code cannot exceed 30 characters'],
    },
    customerName: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      maxlength: [150, 'Customer name cannot exceed 150 characters'],
    },
    legalName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Legal name cannot exceed 150 characters'],
    },
    customerType: {
      type: String,
      enum: [
        'Regular',
        'Retail',
        'Wholesale',
        'Corporate',
        'Government',
        'SEZ / Export',
        'Consumer',
        'Distributor',
        'Other',
      ],
      default: 'Regular',
      index: true,
    },

    // Buyer Hierarchy (Main Buyer & Sub-Buyer mapping)
    isMainBuyer: {
      type: Boolean,
      default: false,
      index: true,
    },
    mainBuyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
      index: true,
    },
    subBuyerType: {
      type: String,
      enum: [
        'None',
        'Individual Trader',
        'Unit / Plant',
        'Retail Counter',
        'Branch Counter',
        'Wholesale Counter',
        'Other',
      ],
      default: 'None',
    },
    territory: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Territory cannot exceed 100 characters'],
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

    // Billing Address Details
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
      maxlength: [20, 'PIN Code cannot exceed 20 characters'],
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
      maxlength: [100, 'Country cannot exceed 100 characters'],
    },

    // Tax & Compliance
    gstRegistrationType: {
      type: String,
      enum: [
        'Unregistered',
        'Regular',
        'Composition',
        'Consumer',
        'SEZ',
        'Overseas',
        'Other',
      ],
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

    // Accounting & Commercial Linkage
    linkedLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    openingBalance: {
      type: Number,
      default: 0,
      min: [0, 'Opening balance must be non-negative'],
    },
    openingBalanceType: {
      type: String,
      enum: ['Dr', 'Cr'],
      default: 'Dr', // Normal for Customers (Receivable)
    },
    creditLimit: {
      type: Number,
      default: 0,
      min: [0, 'Credit limit must be non-negative'],
    },
    creditPeriod: {
      type: Number,
      default: 30, // Default 30 days
      min: [0, 'Credit period must be non-negative'],
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: '30 Days Net Credit',
      maxlength: [150, 'Payment terms cannot exceed 150 characters'],
    },

    // Bank Details (for direct debit/refunds)
    bankName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Bank name cannot exceed 150 characters'],
    },
    accountHolderName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Account holder name cannot exceed 150 characters'],
    },
    accountNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Account number cannot exceed 50 characters'],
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
      maxlength: [150, 'Bank branch cannot exceed 150 characters'],
    },

    // Buyer Profile Extensions (backward-compatible defaults for legacy Customer records)
    accountType: {
      type: String,
      trim: true,
      default: 'Buyer',
    },
    accountSubType: {
      type: String,
      trim: true,
      default: 'Regular',
    },
    mappingType: {
      type: String,
      enum: ['Trader', 'FPO', 'Both', 'Independent', ''],
      default: '',
    },
    mappedFpoIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Fpo',
      },
    ],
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
    district: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'District cannot exceed 100 characters'],
    },

    // Credit Limit Workflow Extensions
    creditLimitProvided: {
      type: Boolean,
      default: false,
    },
    creditLimitApprovalStatus: {
      type: String,
      enum: ['Not Required', 'Pending', 'Approved', 'Rejected'],
      default: 'Not Required',
    },
    creditLimitApprovedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    creditLimitSection: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Credit limit section cannot exceed 150 characters'],
    },

    // Buyer Business Details
    avgDailyListingKg: {
      type: Number,
      default: 0,
      min: [0, 'Average daily listing (KG) cannot be negative'],
    },
    avgDailyTurnover: {
      type: Number,
      default: 0,
      min: [0, 'Average daily turnover cannot be negative'],
    },

    // Buyer Agreement Details
    agreementSigned: {
      type: Boolean,
      default: false,
    },
    agreementDate: {
      type: Date,
      default: null,
    },
    agreementPeriodMonths: {
      type: Number,
      default: null,
      min: [1, 'Agreement period must be at least 1 month'],
    },

    // Security Cheque Details
    securityChequeCollected: {
      type: Boolean,
      default: false,
    },
    securityCheques: {
      type: [securityChequeSchema],
      default: [],
    },

    // TDS / TCS Configuration
    tdsApplicable: {
      type: Boolean,
      default: false,
    },
    tcsApplicable: {
      type: Boolean,
      default: false,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'TDS section cannot exceed 60 characters'],
    },
    tcsSection: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'TCS section cannot exceed 60 characters'],
    },

    // Profile Mapping (Channels / Ledgers, Stock Categories, Stock Items)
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

    // Bill Allocation Method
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

// Compound Index: Unique customerCode per Company
customerSchema.index(
  { companyId: 1, customerCode: 1 },
  { unique: true }
);

// Case-insensitive Index for customerName per Company
customerSchema.index(
  { companyId: 1, customerName: 1 },
  { collation: { locale: 'en', strength: 2 } }
);

// Search indexes
customerSchema.index({ companyId: 1, isMainBuyer: 1 });
customerSchema.index({ companyId: 1, mainBuyerId: 1 });
customerSchema.index({ companyId: 1, status: 1 });
customerSchema.index({ companyId: 1, customerType: 1 });
customerSchema.index({ companyId: 1, gstin: 1 });
customerSchema.index(
  { companyId: 1, accountingCode: 1 },
  {
    name: 'uniq_buyer_company_accounting_code',
    unique: true,
    partialFilterExpression: { accountingCode: { $gt: '' } },
  }
);
customerSchema.index(
  { companyId: 1, pan: 1 },
  {
    name: 'uniq_buyer_company_pan',
    unique: true,
    partialFilterExpression: { pan: { $gt: '' } },
  }
);

customerSchema.virtual('maskedPan').get(function () {
  if (!this.pan || this.pan.length !== 10) return this.pan || '';
  return `${this.pan.slice(0, 2)}••••••${this.pan.slice(8)}`;
});

customerSchema.virtual('maskedAadhaar').get(function () {
  if (!this.aadhaarNumber || this.aadhaarNumber.length < 4) return this.aadhaarNumber || '';
  return `••••••••${this.aadhaarNumber.slice(-4)}`;
});

customerSchema.virtual('maskedAccountNumber').get(function () {
  if (!this.accountNumber || this.accountNumber.length < 4) return this.accountNumber || '';
  return `•••• •••• ${this.accountNumber.slice(-4)}`;
});

customerSchema.set('toJSON', { virtuals: true });
customerSchema.set('toObject', { virtuals: true });

const Customer = mongoose.model('Customer', customerSchema);
export default Customer;

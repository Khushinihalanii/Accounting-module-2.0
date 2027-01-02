import mongoose from 'mongoose';
import { AUDIT_STATUSES, BALANCE_ALIGNMENTS, SUBLEDGER_TYPES } from '../utils/chartOfAccounts.js';

const ledgerSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Ledger name is required'],
      trim: true,
      maxlength: [120, 'Ledger name cannot exceed 120 characters'],
    },
    alias: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Alias cannot exceed 60 characters'],
    },
    code: {
      type: String,
      trim: true,
      default: '',
      maxlength: [30, 'Ledger code cannot exceed 30 characters'],
    },
    accountType: {
      type: String,
      enum: ['General Ledger', 'Customer', 'Vendor', 'Bank', 'Cash', 'Employee', 'Other'],
      default: 'General Ledger',
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      required: [true, 'Accounting group reference is required'],
      index: true,
    },
    // Opening balance amount (always non-negative)
    openingBalance: {
      type: Number,
      default: 0,
      min: [0, 'Opening balance amount must be zero or positive'],
    },
    // Dr (Debit) or Cr (Credit)
    openingBalanceType: {
      type: String,
      enum: ['Dr', 'Cr'],
      default: 'Dr',
    },
    // Side and schedule of the GL. Empty normalBalance = same side as its schedule;
    // empty scheduleNumber = the schedule of its accounting group.
    normalBalance: {
      type: String,
      enum: ['Dr', 'Cr', ''],
      default: '',
    },
    scheduleNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Schedule number cannot exceed 50 characters'],
    },
    // Chart of Accounts details of the client's workbook. All optional; no report calculates with them.
    previousCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [30, 'Previous GL code cannot exceed 30 characters'],
    },
    // Saved for reference only; the side of the GL is normalBalance
    scheduleSign: {
      type: Number,
      enum: [1, -1, null],
      default: null,
    },
    balanceAlignment: {
      type: String,
      enum: [...BALANCE_ALIGNMENTS, ''],
      default: '',
    },
    subledgerType: {
      type: String,
      enum: [...SUBLEDGER_TYPES, ''],
      default: '',
    },
    // Empty = Not Reviewed
    auditStatus: {
      type: String,
      enum: [...AUDIT_STATUSES, ''],
      default: '',
    },
    linkageRemark: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Remark cannot exceed 500 characters'],
    },
    realignmentNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Schedule realignment notes cannot exceed 500 characters'],
    },
    // System-defined ledgers (Cash and Profit & Loss A/c in Tally.ERP 9)
    isSystem: {
      type: Boolean,
      default: false,
      immutable: (doc) => doc.isSystem === true, // prevent altering isSystem once set
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Payment terms cannot exceed 200 characters'],
    },

    // ----------------------------------------------------
    // Group Mapping & Consolidation References
    // ----------------------------------------------------
    groupMapping: {
      creditGroup: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'AccountingGroup',
        default: null,
      },
      debitGroup: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'AccountingGroup',
        default: null,
      },
      consolidationDebitGroup: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'AccountingGroup',
        default: null,
      },
      consolidationCreditGroup: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'AccountingGroup',
        default: null,
      },
    },

    // ----------------------------------------------------
    // Mailing & Contact Details (Applicable for Debtors, Creditors, Banks, etc.)
    // ----------------------------------------------------
    mailingDetails: {
      name: { type: String, trim: true, default: '' },
      contactPerson: { type: String, trim: true, default: '' },
      address: { type: String, trim: true, default: '' },
      addressLine2: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: 'India' },
      state: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      pincode: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
      mobile: { type: String, trim: true, default: '' },
      alternateNumber: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, lowercase: true, default: '' },
      website: { type: String, trim: true, default: '' },
    },

    // ----------------------------------------------------
    // Banking Details (Bank Accounts, Bank OD/OCC)
    // ----------------------------------------------------
    bankingDetails: {
      accountHolderName: { type: String, trim: true, default: '' },
      accountNumber: { type: String, trim: true, default: '' },
      ifscCode: { type: String, trim: true, uppercase: true, default: '' },
      bankName: { type: String, trim: true, default: '' },
      branchName: { type: String, trim: true, default: '' },
      bsrCode: { type: String, trim: true, default: '' },
      bankAccountType: {
        type: String,
        enum: ['Savings', 'Current', 'Cash Credit', 'Overdraft', 'Other', ''],
        default: '',
      },
      enableChequePrinting: { type: Boolean, default: false },
      chequeBookName: { type: String, trim: true, default: '' },
      chequeFrom: { type: String, trim: true, default: '' },
      chequeTo: { type: String, trim: true, default: '' },
    },

    // ----------------------------------------------------
    // Tax & Statutory Details (GST / PAN / Duties & Taxes)
    // ----------------------------------------------------
    taxDetails: {
      legalName: { type: String, trim: true, default: '' },
      tradeName: { type: String, trim: true, default: '' },
      panNumber: { type: String, trim: true, uppercase: true, default: '' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      gstRegistrationType: {
        type: String,
        enum: ['Regular', 'Composition', 'Consumer', 'Unregistered', 'Unknown'],
        default: 'Unregistered',
      },
      isTdsApplicable: { type: Boolean, default: false },
      tdsSection: { type: String, trim: true, default: '' },
      // For Tax / Duties & Taxes Ledgers:
      taxType: {
        type: String,
        enum: ['GST', 'TDS', 'TCS', 'Other', 'Not Applicable'],
        default: 'Not Applicable',
      },
      taxSubtype: {
        type: String,
        trim: true,
        default: '', // CGST, SGST, IGST, Cess
      },
      taxRate: {
        type: Number,
        default: 0,
        min: [0, 'Tax rate cannot be negative'],
      },
      roundingMethod: {
        type: String,
        enum: ['Normal Rounding', 'Upward Rounding', 'Downward Rounding', 'Not Applicable'],
        default: 'Not Applicable',
      },
      roundingLimit: {
        type: Number,
        default: 1,
      },
    },

    // ----------------------------------------------------
    // Tally Specific Accounting Features & Controls
    // ----------------------------------------------------
    maintainBalancesBillByBill: {
      type: Boolean,
      default: false,
    },
    defaultCreditPeriod: {
      type: Number,
      default: 0,
      min: [0, 'Credit period cannot be negative'],
    },
    creditLimit: {
      type: Number,
      default: 0,
      min: [0, 'Credit limit cannot be negative'],
    },
    creditLimitAction: {
      type: String,
      enum: ['none', 'warning', 'block'],
      default: 'warning',
    },
    creditLimitEffectiveDate: {
      type: Date,
      default: null,
    },
    trackOutstanding: {
      type: Boolean,
      default: true,
    },
    allowCreditOverride: {
      type: Boolean,
      default: true,
    },
    costCentresApplicable: {
      type: Boolean,
      default: false,
    },
    hsnSacCode: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for uniqueness: Ledger names must be unique within a Company (case-insensitive)
ledgerSchema.index(
  { company: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);

// Sparse partial unique index for ledger code per company
ledgerSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $gt: '' } },
    collation: { locale: 'en', strength: 2 },
  }
);

// Fast search indexes
ledgerSchema.index({ company: 1, group: 1 });
ledgerSchema.index({ company: 1, isActive: 1 });
ledgerSchema.index({ company: 1, accountType: 1 });
ledgerSchema.index({ company: 1, branch: 1 });

const Ledger = mongoose.model('Ledger', ledgerSchema);
export default Ledger;

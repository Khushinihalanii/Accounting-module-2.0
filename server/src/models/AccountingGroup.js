import mongoose from 'mongoose';
import { MAIN_GROUPS } from '../utils/chartOfAccounts.js';

// 15 Primary Groups + 13 Subgroups = 28 Predefined Groups in Tally.ERP 9
export const PREDEFINED_ACCOUNTING_GROUPS = [
  // ----------------------------------------------------
  // 15 PRIMARY GROUPS (9 Balance Sheet + 6 Profit & Loss)
  // ----------------------------------------------------
  {
    name: 'Capital Account',
    parentName: null,
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Capital and reserves invested in the business by proprietors or partners',
  },
  {
    name: 'Loans (Liability)',
    parentName: null,
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Debts and term loans borrowed by the business',
  },
  {
    name: 'Current Liabilities',
    parentName: null,
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Short term obligations, duties, taxes and creditors payable within 12 months',
  },
  {
    name: 'Fixed Assets',
    parentName: null,
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Long-term tangible and intangible properties held for producing goods or services',
  },
  {
    name: 'Investments',
    parentName: null,
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Financial assets, government bonds, shares, and securities held outside normal operations',
  },
  {
    name: 'Current Assets',
    parentName: null,
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Cash, bank, debtors, stock, and liquid resources convertible to cash within 12 months',
  },
  {
    name: 'Branch / Divisions',
    parentName: null,
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Inter-branch and division clearing accounts',
  },
  {
    name: 'Misc. Expenses (ASSET)',
    parentName: null,
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Preliminary expenses and unamortized fictitious assets',
  },
  {
    name: 'Suspense A/c',
    parentName: null,
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Temporary clearing account for unclassified or unverified receipts and payments',
  },
  {
    name: 'Sales Accounts',
    parentName: null,
    nature: 'Income',
    affectsGrossProfit: true,
    isSubLedger: false,
    description: 'Revenues directly originating from the sale of goods or operating services',
  },
  {
    name: 'Purchase Accounts',
    parentName: null,
    nature: 'Expenses',
    affectsGrossProfit: true,
    isSubLedger: false,
    description: 'Direct expenditures incurred on purchases of goods for resale or raw materials',
  },
  {
    name: 'Direct Incomes',
    parentName: null,
    nature: 'Income',
    affectsGrossProfit: true,
    isSubLedger: false,
    description: 'Operational incomes directly tied to production, trade, or core activity',
  },
  {
    name: 'Indirect Incomes',
    parentName: null,
    nature: 'Income',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Non-operating incomes such as interest received, discount, rent received',
  },
  {
    name: 'Direct Expenses',
    parentName: null,
    nature: 'Expenses',
    affectsGrossProfit: true,
    isSubLedger: false,
    description: 'Direct manufacturing, wages, carriage inward and factory expenses',
  },
  {
    name: 'Indirect Expenses',
    parentName: null,
    nature: 'Expenses',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Administration, selling, distribution, legal, depreciation and office overheads',
  },

  // ----------------------------------------------------
  // 13 SUBGROUPS (Secondary Groups)
  // ----------------------------------------------------
  {
    name: 'Reserves & Surplus',
    parentName: 'Capital Account',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Retained earnings, general reserves, capital reserve, and profit balances',
  },
  {
    name: 'Bank OD A/c',
    parentName: 'Loans (Liability)',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Bank overdrafts and cash credit facility limits granted by banks',
  },
  {
    name: 'Secured Loans',
    parentName: 'Loans (Liability)',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Loans obtained against collateral, mortgages, or pledged tangible assets',
  },
  {
    name: 'Unsecured Loans',
    parentName: 'Loans (Liability)',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Promissory notes, loans from directors/friends without collateral security',
  },
  {
    name: 'Duties & Taxes',
    parentName: 'Current Liabilities',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'GST, TDS, TCS, excise and statutory liabilities payable to government bodies',
  },
  {
    name: 'Provisions',
    parentName: 'Current Liabilities',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Estimated provisions for taxation, bad debts, depreciation and contingencies',
  },
  {
    name: 'Sundry Creditors',
    parentName: 'Current Liabilities',
    nature: 'Liabilities',
    affectsGrossProfit: false,
    isSubLedger: true,
    description: 'Trade suppliers and trade payable accounts for goods or services purchased',
  },
  {
    name: 'Stock-in-Hand',
    parentName: 'Current Assets',
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Opening inventory, work-in-progress, and finished goods inventory',
  },
  {
    name: 'Deposits (Asset)',
    parentName: 'Current Assets',
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Security deposits with landlords, electricity boards, and earnest money',
  },
  {
    name: 'Loans & Advances (Asset)',
    parentName: 'Current Assets',
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Advances paid to suppliers, staff loans, prepaid expenses and receivables',
  },
  {
    name: 'Sundry Debtors',
    parentName: 'Current Assets',
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: true,
    description: 'Trade customers and trade receivable accounts for goods or services sold',
  },
  {
    name: 'Cash-in-Hand',
    parentName: 'Current Assets',
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Physical cash balances, petty cash, and branch cash on hand',
  },
  {
    name: 'Bank Accounts',
    parentName: 'Current Assets',
    nature: 'Assets',
    affectsGrossProfit: false,
    isSubLedger: false,
    description: 'Savings, current, and operative bank balances in commercial banks',
  },
];

const accountingGroupSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Group name is required'],
      trim: true,
      maxlength: [100, 'Group name cannot exceed 100 characters'],
    },
    alias: {
      type: String,
      trim: true,
      maxlength: [50, 'Alias cannot exceed 50 characters'],
      default: '',
    },
    code: {
      type: String,
      trim: true,
      maxlength: [30, 'Group code cannot exceed 30 characters'],
      default: '',
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      default: null,
      index: true,
    },
    nature: {
      type: String,
      enum: {
        values: ['Assets', 'Liabilities', 'Income', 'Expenses'],
        message: '{VALUE} is not a valid accounting nature',
      },
      required: [true, 'Group nature is required'],
    },
    affectsGrossProfit: {
      type: Boolean,
      default: false,
    },
    isSubLedger: {
      type: Boolean,
      default: false, // Group behaves like sub-ledger (e.g. Sundry Debtors / Creditors)
    },
    isSystem: {
      type: Boolean,
      default: false, // True for the 28 predefined Tally groups
    },
    // ── Phase 1: Master Records additions ──────────────────────────────
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    scheduleRequired: {
      type: Boolean,
      default: false,
    },
    scheduleNumber: {
      type: String,
      trim: true,
      maxlength: [50, 'Schedule number cannot exceed 50 characters'],
      default: '',
    },
    // Chart of Accounts details of the client's workbook. Optional; no report calculates with them.
    // The group's own `code` stays the ERP's locked number, so the workbook's code (e.g. 1110) is kept apart.
    subGroupCode: {
      type: String,
      trim: true,
      maxlength: [20, 'Sub-group code cannot exceed 20 characters'],
      default: '',
    },
    mainGroup: {
      type: String,
      enum: [...MAIN_GROUPS, ''],
      default: '',
    },
    nettBalance: {
      type: Boolean,
      default: false,
    },
    // ───────────────────────────────────────────────────────────────────
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index for group name per company (case-insensitive collation)
accountingGroupSchema.index(
  { company: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

// Sparse unique index for group code per company (only when code is non-empty)
accountingGroupSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $gt: '' } },
    collation: { locale: 'en', strength: 2 },
  }
);

export default mongoose.model('AccountingGroup', accountingGroupSchema);

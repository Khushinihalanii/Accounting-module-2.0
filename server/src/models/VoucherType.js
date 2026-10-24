import mongoose from 'mongoose';

/**
 * Standard Tally.ERP 9 Voucher Categories
 * Represents the fundamental accounting or inventory nature from which all voucher types derive.
 */
export const VOUCHER_CATEGORIES = [
  // Core Accounting Categories
  'Contra',
  'Payment',
  'Receipt',
  'Journal',
  'Sales',
  'Purchase',
  'Credit Note',
  'Debit Note',
  // Standard Inventory & Non-Accounting Categories (Tally.ERP 9)
  'Receipt Note',
  'Delivery Note',
  'Rejections In',
  'Rejections Out',
  'Stock Journal',
  'Physical Stock',
  'Memorandum',
  'Reversing Journal',
];

/**
 * Numbering Methods supported in Tally.ERP 9
 */
export const NUMBERING_METHODS = [
  'Automatic',
  'Automatic (Manual Override)',
  'Manual',
  'None',
];

/**
 * Restart Numbering Periodicities
 */
export const RESTART_PERIODICITIES = [
  'Never',
  'Daily',
  'Weekly',
  'Monthly',
  'Yearly',
];

/**
 * Standard Predefined Voucher Types seeded for every company in Tally.ERP 9
 */
export const PREDEFINED_VOUCHER_TYPES = [
  // Core Accounting Voucher Types
  {
    name: 'Contra',
    category: 'Contra',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Internal funds transfer between cash and bank accounts or between multiple bank accounts.',
  },
  {
    name: 'Payment',
    category: 'Payment',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Payments made by cash or bank for expenses, creditors settlements, or asset purchases.',
  },
  {
    name: 'Receipt',
    category: 'Receipt',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Receipts deposited into cash or bank from debtors, revenue, capital, or refunds.',
  },
  {
    name: 'Journal',
    category: 'Journal',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Adjustment entries, depreciation, provisions, opening balance adjustments, and non-cash transfers.',
  },
  {
    name: 'Sales',
    category: 'Sales',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Billing and invoicing for sale of merchandise, goods, or professional services.',
  },
  {
    name: 'Purchase',
    category: 'Purchase',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Inward billing and invoicing for procurement of goods, raw materials, or services.',
  },
  {
    name: 'Credit Note',
    category: 'Credit Note',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Credit allowed to customers for sales returns, rate differences, or trade discounts.',
  },
  {
    name: 'Debit Note',
    category: 'Debit Note',
    nature: 'Accounting',
    numberingMethod: 'Automatic',
    description: 'Debit claims sent to suppliers for purchase returns, short shipments, or rate overcharges.',
  },

  // Standard Inventory & Memorandum Types
  {
    name: 'Receipt Note',
    category: 'Receipt Note',
    nature: 'Inventory',
    numberingMethod: 'Automatic',
    description: 'Recording physical receipt of goods from suppliers prior to supplier invoice generation (Goods Inward).',
  },
  {
    name: 'Delivery Note',
    category: 'Delivery Note',
    nature: 'Inventory',
    numberingMethod: 'Automatic',
    description: 'Recording physical delivery of goods to customers prior to sales invoice generation (Goods Outward).',
  },
  {
    name: 'Rejections In',
    category: 'Rejections In',
    nature: 'Inventory',
    numberingMethod: 'Automatic',
    description: 'Recording inventory returned by customers before sales invoice or credit note adjustment.',
  },
  {
    name: 'Rejections Out',
    category: 'Rejections Out',
    nature: 'Inventory',
    numberingMethod: 'Automatic',
    description: 'Recording inventory rejected and returned to suppliers before purchase invoice or debit note adjustment.',
  },
  {
    name: 'Stock Journal',
    category: 'Stock Journal',
    nature: 'Inventory',
    numberingMethod: 'Automatic',
    description: 'Inter-godown stock transfers and consumption/manufacturing conversion of items.',
  },
  {
    name: 'Physical Stock',
    category: 'Physical Stock',
    nature: 'Inventory',
    numberingMethod: 'Automatic',
    description: 'Recording actual verified physical inventory count to reconcile discrepancies.',
  },
  {
    name: 'Memorandum',
    category: 'Memorandum',
    nature: 'Non-Accounting',
    numberingMethod: 'Automatic',
    description: 'Provisional/reminder voucher that does not impact financial books or inventory ledgers until converted.',
  },
  {
    name: 'Reversing Journal',
    category: 'Reversing Journal',
    nature: 'Non-Accounting',
    numberingMethod: 'Automatic',
    description: 'Provisional journal entries that automatically reverse on a specified date.',
  },
];

const voucherTypeSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Voucher type name is required'],
      trim: true,
      maxlength: [100, 'Voucher type name cannot exceed 100 characters'],
    },
    alias: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Alias cannot exceed 50 characters'],
    },
    category: {
      type: String,
      required: [true, 'Voucher category is required'],
      enum: {
        values: VOUCHER_CATEGORIES,
        message: 'Invalid voucher category: {VALUE}',
      },
    },
    nature: {
      type: String,
      enum: ['Accounting', 'Inventory', 'Non-Accounting'],
      default: 'Accounting',
    },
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

    // -------------------------------------------------------------------
    // Voucher Numbering Configuration (Tally.ERP 9 Method of Numbering)
    // -------------------------------------------------------------------
    numberingMethod: {
      type: String,
      enum: {
        values: NUMBERING_METHODS,
        message: 'Invalid numbering method: {VALUE}',
      },
      default: 'Automatic',
    },
    preventDuplicates: {
      type: Boolean,
      default: true, // Useful for Manual or Automatic overrides
    },
    startingNumber: {
      type: Number,
      default: 1,
      min: [1, 'Starting number must be at least 1'],
    },
    widthOfNumericalPart: {
      type: Number,
      default: 0,
      min: [0, 'Width cannot be negative'],
      max: [10, 'Width cannot exceed 10'],
    },
    prefillWithZero: {
      type: Boolean,
      default: false,
    },
    restartPeriodicity: {
      type: String,
      enum: RESTART_PERIODICITIES,
      default: 'Yearly',
    },
    prefix: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Prefix cannot exceed 20 characters'],
    },
    suffix: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Suffix cannot exceed 20 characters'],
    },

    // -------------------------------------------------------------------
    // Voucher Behavior & Accounting Options (Tally.ERP 9)
    // -------------------------------------------------------------------
    allowZeroValuedTransactions: {
      type: Boolean,
      default: false,
    },
    isOptionalByDefault: {
      type: Boolean,
      default: false,
    },
    allowNarrationPerLedger: {
      type: Boolean,
      default: false,
    },
    allowCommonNarration: {
      type: Boolean,
      default: true,
    },
    printAfterSaving: {
      type: Boolean,
      default: false,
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

// Compound unique index on company + name (case-insensitive)
voucherTypeSchema.index(
  { company: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

// Fast category and status filtering
voucherTypeSchema.index({ company: 1, category: 1, isActive: 1 });
voucherTypeSchema.index({ company: 1, isSystem: 1 });

const VoucherType = mongoose.model('VoucherType', voucherTypeSchema);
export default VoucherType;

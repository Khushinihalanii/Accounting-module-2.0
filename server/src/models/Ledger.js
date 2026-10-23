import mongoose from 'mongoose';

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

    // ----------------------------------------------------
    // Mailing & Contact Details (Applicable for Debtors, Creditors, Banks, etc.)
    // ----------------------------------------------------
    mailingDetails: {
      name: { type: String, trim: true, default: '' },
      address: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: 'India' },
      state: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      pincode: { type: String, trim: true, default: '' },
    },

    // ----------------------------------------------------
    // Banking Details
    // ----------------------------------------------------
    bankingDetails: {
      accountNumber: { type: String, trim: true, default: '' },
      ifscCode: { type: String, trim: true, uppercase: true, default: '' },
      bankName: { type: String, trim: true, default: '' },
      branchName: { type: String, trim: true, default: '' },
    },

    // ----------------------------------------------------
    // Tax & Statutory Details (GST / PAN)
    // ----------------------------------------------------
    taxDetails: {
      panNumber: { type: String, trim: true, uppercase: true, default: '' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      gstRegistrationType: {
        type: String,
        enum: ['Regular', 'Composition', 'Consumer', 'Unregistered', 'Unknown'],
        default: 'Unregistered',
      },
    },

    // ----------------------------------------------------
    // Tally Specific Accounting Features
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
    costCentresApplicable: {
      type: Boolean,
      default: false,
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

// Fast search indexes
ledgerSchema.index({ company: 1, group: 1 });
ledgerSchema.index({ company: 1, isActive: 1 });

const Ledger = mongoose.model('Ledger', ledgerSchema);
export default Ledger;

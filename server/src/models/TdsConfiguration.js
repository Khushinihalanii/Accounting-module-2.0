import mongoose from 'mongoose';

const taxDetailItemSchema = new mongoose.Schema(
  {
    taxId: {
      type: String,
      trim: true,
      default: '',
    },
    taxDescription: {
      type: String,
      trim: true,
      default: '',
    },
    tdsPercentage: {
      type: Number,
      min: [0, 'TDS percentage cannot be negative'],
      max: [100, 'TDS percentage cannot exceed 100%'],
      default: 0.1,
    },
    thresholdAmount: {
      type: Number,
      min: [0, 'Threshold amount cannot be negative'],
      default: 5000000,
    },
    accountCode: {
      type: String,
      trim: true,
      default: '',
    },
    tdsAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      set: (v) => (!v ? null : v),
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { _id: true }
);

const tdsConfigurationSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    // Document / Rule identification
    documentNumber: {
      type: String,
      required: [true, 'Document number is required'],
      trim: true,
      uppercase: true,
      maxlength: [50, 'Document number cannot exceed 50 characters'],
    },
    documentDate: {
      type: Date,
      required: [true, 'Document date is required'],
      default: Date.now,
    },
    ruleName: {
      type: String,
      required: [true, 'TDS rule name is required'],
      trim: true,
      maxlength: [150, 'TDS rule name cannot exceed 150 characters'],
    },
    tdsAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'TDS Account ledger is required'],
      index: true,
    },
    tdsNature: {
      type: String,
      required: [true, 'TDS Nature / Section is required'],
      trim: true,
      index: true,
    },
    sectionDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Section description cannot exceed 200 characters'],
    },
    actFramework: {
      type: String,
      enum: ['IT_ACT_1961', 'IT_ACT_2025', 'BOTH'],
      default: 'BOTH',
    },
    transactionType: {
      type: String,
      enum: [
        'Purchase',
        'Service',
        'Contract',
        'Professional Fees',
        'Rent',
        'Commission',
        'Interest',
        'Other',
      ],
      default: 'Purchase',
    },
    applicableTo: {
      type: String,
      enum: [
        'Vendor',
        'Contractor',
        'Professional',
        'Landlord',
        'Company',
        'Individual_HUF',
        'All',
      ],
      default: 'Vendor',
    },
    tdsPercentage: {
      type: Number,
      required: [true, 'TDS percentage is required'],
      min: [0, 'TDS percentage cannot be negative'],
      max: [100, 'TDS percentage cannot exceed 100%'],
      default: 0.1,
    },
    effectiveFrom: {
      type: Date,
      required: [true, 'Effective From date is required'],
      index: true,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },

    // Section B: Threshold Configuration
    thresholdType: {
      type: String,
      enum: ['Single Transaction', 'Financial Year Aggregate', 'Both'],
      default: 'Financial Year Aggregate',
    },
    thresholdAmount: {
      type: Number,
      required: [true, 'Threshold amount is required'],
      min: [0, 'Threshold amount cannot be negative'],
      default: 5000000, // ₹50 Lakh default client requirement
    },
    singleTransactionThreshold: {
      type: Number,
      min: [0, 'Single transaction threshold cannot be negative'],
      default: 0,
    },
    nonPanTdsPercentage: {
      type: Number,
      min: [0, 'Non-PAN TDS percentage cannot be negative'],
      max: [100, 'Non-PAN TDS percentage cannot exceed 100%'],
      default: 20,
    },
    thresholdBasis: {
      type: String,
      enum: ['Invoice Amount', 'Taxable Amount', 'Payment Amount', 'Configurable'],
      default: 'Invoice Amount',
    },
    deductionRule: {
      type: String,
      enum: ['Exceeding Threshold', 'Full Amount Once Crossed'],
      default: 'Exceeding Threshold',
    },
    thresholdTracking: {
      vendorWise: { type: Boolean, default: true },
      financialYearWise: { type: Boolean, default: true },
      cumulativeTransactionValue: { type: Boolean, default: true },
    },

    // Section C: GST Treatment
    gstApplicable: {
      type: Boolean,
      default: true,
    },
    gstTreatment: {
      type: String,
      enum: [
        'Include GST in TDS Calculation',
        'Exclude GST from TDS Calculation',
        'Conditional',
      ],
      default: 'Include GST in TDS Calculation',
    },
    gstComponents: {
      type: [String],
      enum: ['CGST', 'SGST', 'IGST'],
      default: ['CGST', 'SGST', 'IGST'],
    },
    gstSeparatelyIndicated: {
      type: Boolean,
      default: true,
    },
    calculationBase: {
      type: String,
      enum: ['Before GST', 'After GST', 'Conditional'],
      default: 'After GST',
    },

    // Section D: TDS Deduction Rules
    automaticCalculation: {
      type: Boolean,
      default: true,
    },
    deductionTrigger: {
      type: String,
      enum: [
        'At Invoice / Credit Entry',
        'At Payment Entry',
        'Earlier of Credit or Payment',
      ],
      default: 'Earlier of Credit or Payment',
    },
    applyVendorCumulativeThreshold: {
      type: Boolean,
      default: true,
    },
    recalculateOnSubsequent: {
      type: Boolean,
      default: true,
    },
    generateAutomaticAccountingEntry: {
      type: Boolean,
      default: true,
    },
    allowManualOverride: {
      type: Boolean,
      default: true,
    },

    // Section E: Accounting Mapping
    tdsPayableLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'TDS Payable ledger mapping is required'],
    },
    expenseLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      set: (v) => (!v ? null : v),
    },
    vendorLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      set: (v) => (!v ? null : v),
    },
    adjustmentLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      set: (v) => (!v ? null : v),
    },

    // Dynamic Tax Details Grid
    taxDetails: {
      type: [taxDetailItemSchema],
      default: [],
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

// Compound index to guarantee uniqueness of document number within each company
tdsConfigurationSchema.index({ company: 1, documentNumber: 1 }, { unique: true });
tdsConfigurationSchema.index({ company: 1, status: 1, tdsNature: 1 });
tdsConfigurationSchema.index({ company: 1, effectiveFrom: 1, effectiveTo: 1 });

const TdsConfiguration = mongoose.model('TdsConfiguration', tdsConfigurationSchema);
export default TdsConfiguration;


import mongoose from 'mongoose';

const interestRuleSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Rule name is required'],
      trim: true,
      maxlength: [120, 'Rule name cannot exceed 120 characters'],
    },
    interestType: {
      type: String,
      enum: ['receivable', 'payable'],
      required: [true, 'Interest type is required (receivable or payable)'],
      default: 'receivable',
      index: true,
    },
    // Applicable to specific Ledger (optional)
    ledger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    // Or applicable to an entire Accounting Group (optional default)
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      default: null,
      index: true,
    },
    // Percentage rate (e.g. 18 for 18%)
    rate: {
      type: Number,
      required: [true, 'Interest rate is required'],
      min: [0, 'Interest rate cannot be negative'],
    },
    // Period for the rate
    ratePeriod: {
      type: String,
      enum: ['yearly', 'monthly', 'daily'],
      default: 'yearly',
    },
    calculationMethod: {
      type: String,
      enum: ['simple'],
      default: 'simple',
    },
    // Grace period in days after due date
    gracePeriod: {
      type: Number,
      default: 0,
      min: [0, 'Grace period cannot be negative'],
    },
    // How grace period affects overdue calculation:
    // 'deduct_grace_period': Overdue days = Math.max(0, daysAfterDue - gracePeriod)
    // 'charge_from_due_date': If daysAfterDue > gracePeriod, Overdue days = daysAfterDue
    gracePeriodTreatment: {
      type: String,
      enum: ['deduct_grace_period', 'charge_from_due_date'],
      default: 'deduct_grace_period',
    },
    calculateOn: {
      type: String,
      enum: ['bill_wise', 'balance'],
      default: 'bill_wise',
    },
    // Default credit period in days if not set on the ledger
    defaultCreditPeriod: {
      type: Number,
      default: 30,
      min: [0, 'Default credit period cannot be negative'],
    },
    effectiveFrom: {
      type: Date,
      required: [true, 'Effective from date is required'],
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
    // Default ledger for booking interest (Interest Received for receivables / Interest Paid for payables)
    interestLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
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
      maxlength: [500, 'Description cannot exceed 500 characters'],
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

// Compound indexes
interestRuleSchema.index({ company: 1, interestType: 1, status: 1 });
interestRuleSchema.index({ company: 1, ledger: 1 });
interestRuleSchema.index({ company: 1, group: 1 });

const InterestRule = mongoose.model('InterestRule', interestRuleSchema);
export default InterestRule;


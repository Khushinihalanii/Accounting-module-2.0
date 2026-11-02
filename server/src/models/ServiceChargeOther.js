import mongoose from 'mongoose';

const serviceChargeOtherSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    // Unique service charge master code within the company
    serviceCode: {
      type: String,
      required: [true, 'Service Code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Service Code cannot exceed 30 characters'],
    },
    serviceName: {
      type: String,
      required: [true, 'Service Name is required'],
      trim: true,
      maxlength: [150, 'Service Name cannot exceed 150 characters'],
    },
    serviceType: {
      type: String,
      required: [true, 'Service Type is required'],
      trim: true,
      default: 'Maintenance Services',
      maxlength: [100, 'Service Type cannot exceed 100 characters'],
    },
    serviceTypeCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'MSC',
      maxlength: [20, 'Service Type Code cannot exceed 20 characters'],
    },
    // Branch scope (null = All Branches / Global)
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    // Optional default vendor / service provider from Ledger master
    serviceProvider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    // Expense Ledger for posting service charge costs
    expenseAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Expense Account ledger is required'],
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Remarks cannot exceed 500 characters'],
    },

    // TDS Configuration Linkage
    tdsApplicable: {
      type: Boolean,
      default: true,
    },
    tdsConfiguration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
    },
    serviceNature: {
      type: String,
      trim: true,
      default: '194C',
      maxlength: [50, 'Service Nature cannot exceed 50 characters'],
    },
    tdsAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    tdsPercentage: {
      type: Number,
      min: [0, 'TDS percentage cannot be negative'],
      max: [100, 'TDS percentage cannot exceed 100%'],
      default: 1.0,
    },
    effectiveFrom: {
      type: Date,
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },

    // Featzsoft Additional Specific Configuration
    poojaType: {
      type: String,
      enum: ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUALLY', 'SPECIAL'],
      default: 'NONE',
    },
    subscriptionType: {
      type: String,
      enum: ['NONE', 'ONE_TIME', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUALLY'],
      default: 'NONE',
    },
    defaultTaxRate: {
      type: Number,
      min: [0, 'Default tax rate cannot be negative'],
      default: 18, // standard 18% GST default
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
serviceChargeOtherSchema.index({ company: 1, serviceCode: 1 }, { unique: true });
serviceChargeOtherSchema.index({ company: 1, status: 1 });
serviceChargeOtherSchema.index({ company: 1, serviceType: 1 });
serviceChargeOtherSchema.index({ company: 1, branch: 1 });

const ServiceChargeOther = mongoose.model('ServiceChargeOther', serviceChargeOtherSchema);
export default ServiceChargeOther;

import mongoose from 'mongoose';

const agentSchema = new mongoose.Schema(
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
    agentCode: {
      type: String,
      required: [true, 'Agent code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Agent code cannot exceed 30 characters'],
    },
    agentName: {
      type: String,
      required: [true, 'Agent / Broker name is required'],
      trim: true,
      maxlength: [150, 'Agent name cannot exceed 150 characters'],
    },
    agentType: {
      type: String,
      enum: [
        'Individual',
        'Agency',
        'Broker',
        'Corporate Agent',
        'Commission Agent',
        'Other',
      ],
      default: 'Individual',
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
      maxlength: [250, 'Address Line 2 cannot exceed 250 characters'],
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

    // Tax & Statutory Identification
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [10, 'PAN cannot exceed 10 characters'],
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [15, 'GSTIN cannot exceed 15 characters'],
    },

    // Commission Configuration
    commissionType: {
      type: String,
      enum: ['Percentage', 'Fixed'],
      default: 'Percentage',
    },
    commissionRate: {
      type: Number,
      default: 2.5,
      min: [0, 'Commission rate cannot be negative'],
      max: [100, 'Commission rate cannot exceed 100%'],
    },
    fixedCommissionAmount: {
      type: Number,
      default: 0,
      min: [0, 'Fixed commission amount cannot be negative'],
    },
    commissionBasis: {
      type: String,
      enum: [
        'Net Sales Amount',
        'Gross Sales / Invoice Value',
        'Eligible Basic Sales Value',
        'Quantity / Unit Based',
        'Per Transaction / Deal',
      ],
      default: 'Net Sales Amount',
    },

    // TDS Compliance (Section 194H - Brokerage / Commission)
    tdsApplicable: {
      type: Boolean,
      default: true,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '194H',
      maxlength: [30, 'TDS section cannot exceed 30 characters'],
    },
    tdsRate: {
      type: Number,
      default: 5, // Statutory standard rate 5% for Section 194H
      min: [0, 'TDS rate cannot be negative'],
      max: [100, 'TDS rate cannot exceed 100%'],
    },
    tdsThreshold: {
      type: Number,
      default: 15000, // Statutory threshold for Section 194H
      min: [0, 'TDS threshold cannot be negative'],
    },
    tdsConfigurationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
    },
    effectiveFrom: {
      type: Date,
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },

    // Accounting & Commercial Configuration
    commissionExpenseLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    agentPayableLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    tdsPayableLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    costCentreId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
      index: true,
    },
    paymentTerms: {
      type: String,
      trim: true,
      default: '15 Days Net Credit',
      maxlength: [150, 'Payment terms cannot exceed 150 characters'],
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

// Compound Index: Unique agentCode per Company
agentSchema.index(
  { companyId: 1, agentCode: 1 },
  { unique: true }
);

// Case-insensitive Index for agentName per Company
agentSchema.index(
  { companyId: 1, agentName: 1 },
  { collation: { locale: 'en', strength: 2 } }
);

// Search & Filter indexes
agentSchema.index({ companyId: 1, status: 1 });
agentSchema.index({ companyId: 1, agentType: 1 });
agentSchema.index({ companyId: 1, pan: 1 });
agentSchema.index({ companyId: 1, gstin: 1 });
agentSchema.index({ companyId: 1, tdsApplicable: 1 });

const Agent = mongoose.model('Agent', agentSchema);
export default Agent;

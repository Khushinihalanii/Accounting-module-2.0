import mongoose from 'mongoose';

const contractorSchema = new mongoose.Schema(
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
    contractorCode: {
      type: String,
      required: [true, 'Contractor code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Contractor code cannot exceed 30 characters'],
    },
    contractorName: {
      type: String,
      required: [true, 'Contractor name is required'],
      trim: true,
      maxlength: [150, 'Contractor name cannot exceed 150 characters'],
    },
    legalName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Legal name cannot exceed 150 characters'],
    },
    contractorType: {
      type: String,
      enum: [
        'Individual',
        'Company',
        'Partnership',
        'Proprietorship',
        'LLP',
        'HUF',
        'Society/Trust',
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
    website: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Website URL cannot exceed 150 characters'],
    },

    // Address Details
    addressLine1: {
      type: String,
      trim: true,
      default: '',
      maxlength: [250, 'Address Line 1 cannot exceed 250 characters'],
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
    district: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'District cannot exceed 100 characters'],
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

    // Banking Details (Sensitive Data)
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
    branchName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Branch name cannot exceed 150 characters'],
    },

    // Tax & Compliance
    gstRegistrationType: {
      type: String,
      enum: ['Unregistered', 'Regular', 'Composition', 'Consumer', 'Other'],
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

    // TDS Compliance (Section 194C / Work Contracts)
    tdsApplicable: {
      type: Boolean,
      default: true,
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '194C',
      maxlength: [30, 'TDS section cannot exceed 30 characters'],
    },
    tdsConfigurationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
    },
    contractorClassification: {
      type: String,
      enum: ['Individual_HUF', 'Company', 'Partnership', 'Other'],
      default: 'Individual_HUF',
    },
    tdsRate: {
      type: Number,
      default: 1, // Default 1% for Individual/HUF under Sec 194C (2% for Company)
      min: [0, 'TDS rate cannot be negative'],
      max: [100, 'TDS rate cannot exceed 100%'],
    },
    lowerDeductionCertificate: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Lower deduction certificate cannot exceed 50 characters'],
    },
    labourLicenseNo: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Labour license number cannot exceed 50 characters'],
    },
    pfEsicRegistration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'PF/ESIC registration cannot exceed 50 characters'],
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
      default: 'Cr', // Default Credit balance for Contractor / Sundry Creditor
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

// Compound Index: Unique contractorCode per Company
contractorSchema.index(
  { companyId: 1, contractorCode: 1 },
  { unique: true }
);

// Case-insensitive Index for contractorName per Company
contractorSchema.index(
  { companyId: 1, contractorName: 1 },
  { collation: { locale: 'en', strength: 2 } }
);

// Search & Filter indexes
contractorSchema.index({ companyId: 1, status: 1 });
contractorSchema.index({ companyId: 1, contractorType: 1 });
contractorSchema.index({ companyId: 1, gstin: 1 });
contractorSchema.index({ companyId: 1, pan: 1 });
contractorSchema.index({ companyId: 1, tdsApplicable: 1 });

const Contractor = mongoose.model('Contractor', contractorSchema);
export default Contractor;

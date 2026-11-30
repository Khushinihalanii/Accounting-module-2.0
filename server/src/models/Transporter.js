import mongoose from 'mongoose';

const transporterSchema = new mongoose.Schema(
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
    transporterCode: {
      type: String,
      required: [true, 'Transporter code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Transporter code cannot exceed 30 characters'],
    },
    transporterName: {
      type: String,
      required: [true, 'Transporter name is required'],
      trim: true,
      maxlength: [150, 'Transporter name cannot exceed 150 characters'],
    },
    transporterType: {
      type: String,
      enum: [
        'Company',
        'Individual',
        'Fleet Owner',
        'Logistics Partner',
        'Proprietorship',
        'Partnership',
        'Other',
      ],
      default: 'Company',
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

    // Tax & Transport Information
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
    // TRANSIN / Transporter ID for E-Way Bill Part B & generation
    transporterId: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [30, 'Transporter ID cannot exceed 30 characters'],
      index: true,
    },
    transportMode: {
      type: String,
      enum: ['Road', 'Rail', 'Air', 'Ship'],
      default: 'Road',
    },
    defaultVehicleNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [30, 'Vehicle number cannot exceed 30 characters'],
    },

    // Accounting Configuration
    freightExpenseLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    freightPayableLedgerId: {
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

// Compound Index: Unique transporterCode per Company
transporterSchema.index(
  { companyId: 1, transporterCode: 1 },
  { unique: true }
);

// Case-insensitive Index for transporterName per Company
transporterSchema.index(
  { companyId: 1, transporterName: 1 },
  { collation: { locale: 'en', strength: 2 } }
);

// Search & Filter indexes
transporterSchema.index({ companyId: 1, status: 1 });
transporterSchema.index({ companyId: 1, transporterType: 1 });
transporterSchema.index({ companyId: 1, transporterId: 1 });
transporterSchema.index({ companyId: 1, gstin: 1 });
transporterSchema.index({ companyId: 1, pan: 1 });

const Transporter = mongoose.model('Transporter', transporterSchema);
export default Transporter;

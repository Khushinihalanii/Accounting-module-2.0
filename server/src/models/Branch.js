import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Parent company reference is required'],
    },
    name: {
      type: String,
      required: [true, 'Branch name is required'],
      trim: true,
      maxlength: [100, 'Branch name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Branch code is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Branch code cannot exceed 20 characters'],
    },
    // Operational Address (officeAddress mirrors address for backward compatibility)
    address: {
      type: String,
      trim: true,
      default: '',
    },
    officeAddress: {
      type: String,
      trim: true,
      default: '',
    },
    communicationAddress: {
      type: String,
      trim: true,
      default: '',
    },
    // District (district mirrors city for backward compatibility)
    city: {
      type: String,
      trim: true,
      default: '',
    },
    district: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
    },
    // Contact (mobile mirrors phone for backward compatibility)
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    personalEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    // FPO Master reference & read-only auto-filled profile snapshot.
    // Branches saved before the FPO Master link hold their company's id here, so read it
    // through branchFpoService instead of populate().
    fpoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      default: null,
    },
    fpoCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    fpoName: {
      type: String,
      trim: true,
      default: '',
    },
    registeredUnder: {
      type: String,
      trim: true,
      default: '',
    },
    dateOfIncorporation: {
      type: Date,
      default: null,
    },
    cinNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    tanNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    pfRegistrationCode: {
      type: String,
      trim: true,
      default: '',
    },
    esicRegistrationCode: {
      type: String,
      trim: true,
      default: '',
    },
    ptOrganizationNo: {
      type: String,
      trim: true,
      default: '',
    },
    ptEmployerNo: {
      type: String,
      trim: true,
      default: '',
    },
    registeredAddress: {
      type: String,
      trim: true,
      default: '',
    },
    hasSeparateGstin: {
      type: Boolean,
      default: false,
    },
    logo: {
      type: String,
      default: '',
    },
    useFpoLogo: {
      type: Boolean,
      default: true,
    },
    gstRegistrationType: {
      type: String,
      enum: ['Regular', 'Composition', 'Consumer', 'Unregistered', 'SEZ'],
      default: 'Unregistered',
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    stateCode: {
      type: String,
      trim: true,
      default: '',
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    gstRegistrationDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Division',
      default: null,
    },
    zone: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Zone',
      default: null,
    },
    isPrimary: {
      type: Boolean,
      default: false,
    },
    isDefault: {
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

// Compound index: Unique branch code per company
branchSchema.index({ company: 1, code: 1 }, { unique: true });
branchSchema.index({ company: 1, status: 1 });
branchSchema.index({ company: 1, gstin: 1 });
branchSchema.index({ fpoId: 1 });

const Branch = mongoose.model('Branch', branchSchema);
export default Branch;

import mongoose from 'mongoose';
import {
  PAN_REGEX,
  TAN_REGEX,
  GSTIN_REGEX,
  MOBILE_REGEX,
  EMAIL_REGEX,
} from '../utils/branchProfileUtils.js';

const logoMetadataSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true, maxlength: 300, default: '' },
    fileName: { type: String, trim: true, maxlength: 200, default: '' },
    mimeType: {
      type: String,
      trim: true,
      enum: ['image/png', 'image/jpeg', 'image/jpg', ''],
      default: '',
    },
    size: { type: Number, min: 0, max: 2 * 1024 * 1024, default: 0 },
    storageKey: { type: String, trim: true, maxlength: 200, default: '' },
    uploadedAt: { type: Date, default: null },
  },
  { _id: false }
);

const fpoSchema = new mongoose.Schema(
  {
    fpoCode: {
      type: String,
      required: [true, 'FPO Code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'FPO Code cannot exceed 30 characters'],
    },
    fpoName: {
      type: String,
      required: [true, 'FPO Name is required'],
      trim: true,
      maxlength: [200, 'FPO Name cannot exceed 200 characters'],
    },
    normalizedFpoName: {
      type: String,
      trim: true,
      lowercase: true,
    },
    registeredUnder: {
      type: String,
      required: [true, 'Registered Under type is required'],
      trim: true,
      maxlength: [160, 'Registered Under cannot exceed 160 characters'],
    },
    dateOfIncorporation: {
      type: Date,
      required: [true, 'Date of Incorporation / Registration is required'],
    },
    cinOrRegNo: {
      type: String,
      required: [true, 'CIN / Registration No. is required'],
      trim: true,
      uppercase: true,
      maxlength: [60, 'CIN / Registration No. cannot exceed 60 characters'],
    },
    faceValuePerShare: {
      type: Number,
      required: [true, 'Face Value per Share (Rs.) is required'],
      min: [0, 'Face Value per Share cannot be negative'],
    },

    // Section B – Statutory Information
    pan: {
      type: String,
      required: [true, 'PAN No. is required'],
      trim: true,
      uppercase: true,
      validate: {
        validator: (v) => PAN_REGEX.test(v || ''),
        message: 'PAN No. must follow the 10-character format AAAAA9999A',
      },
    },
    tan: {
      type: String,
      required: [true, 'TAN No. is required'],
      trim: true,
      uppercase: true,
      validate: {
        validator: (v) => TAN_REGEX.test(v || ''),
        message: 'TAN No. must follow the 10-character format AAAA99999A',
      },
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: undefined,
      validate: {
        validator: (v) => !v || GSTIN_REGEX.test(v),
        message: 'GST No. must be a valid 15-character GSTIN',
      },
    },
    pfRegistrationCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [40, 'PF Registration Code cannot exceed 40 characters'],
    },
    esicRegistrationCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [40, 'ESIC Registration Code cannot exceed 40 characters'],
    },
    professionalTaxNo: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [40, 'Professional Tax No. cannot exceed 40 characters'],
    },

    // Section C – Address & Communication Details (3 strictly independent addresses)
    registeredAddress: {
      type: String,
      required: [true, 'Registered Address is required'],
      trim: true,
      maxlength: [500, 'Registered Address cannot exceed 500 characters'],
    },
    officeAddress: {
      type: String,
      required: [true, 'Office Address is required'],
      trim: true,
      maxlength: [500, 'Office Address cannot exceed 500 characters'],
    },
    communicationAddress: {
      type: String,
      required: [true, 'Communication Address is required'],
      trim: true,
      maxlength: [500, 'Communication Address cannot exceed 500 characters'],
    },
    // Mandatory in the form (fpoService). Not required here, because FPOs saved before these fields
    // existed must still allow a status change.
    country: { type: String, trim: true, default: '', maxlength: [100, 'Country cannot exceed 100 characters'] },
    state: { type: String, trim: true, default: '', maxlength: [100, 'State Name cannot exceed 100 characters'] },
    district: { type: String, trim: true, default: '', maxlength: [100, 'District cannot exceed 100 characters'] },
    pinCode: { type: String, trim: true, default: '', maxlength: [12, 'Pin Code cannot exceed 12 characters'] },
    mobile: {
      type: String,
      required: [true, 'Mobile No. is required'],
      trim: true,
      validate: {
        validator: (v) => MOBILE_REGEX.test(v || ''),
        message: 'Mobile No. must be a valid 10-digit Indian mobile number starting with 6-9',
      },
    },
    officialEmail: {
      type: String,
      required: [true, 'Official Email is required'],
      trim: true,
      lowercase: true,
      validate: {
        validator: (v) => EMAIL_REGEX.test(v || ''),
        message: 'Official Email must be a valid email address',
      },
    },
    personalEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      validate: {
        validator: (v) => !v || EMAIL_REGEX.test(v),
        message: 'Personal Email must be a valid email address',
      },
    },

    // Section D – Branding & Status (Metadata only; never binary image data)
    logo: {
      type: logoMetadataSchema,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },

    // Optional tenant linkage for company-scoped access while preserving central FPO support
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
      index: true,
    },
    isMigrated: {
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

fpoSchema.index({ fpoCode: 1 }, { unique: true });
fpoSchema.index({ cinOrRegNo: 1 }, { unique: true });
fpoSchema.index({ pan: 1 }, { unique: true });
fpoSchema.index(
  { gstin: 1 },
  {
    unique: true,
    partialFilterExpression: { gstin: { $type: 'string', $gt: '' } },
  }
);
fpoSchema.index({ status: 1, fpoCode: 1 });
fpoSchema.index({ normalizedFpoName: 1 });

fpoSchema.pre('validate', function normalizeFpoFields(next) {
  if (typeof this.fpoCode === 'string') {
    this.fpoCode = this.fpoCode.trim().toUpperCase();
  }
  if (typeof this.fpoName === 'string') {
    this.fpoName = this.fpoName.trim().replace(/\s+/g, ' ');
    this.normalizedFpoName = this.fpoName.toLowerCase();
  }
  if (typeof this.registeredUnder === 'string') {
    this.registeredUnder = this.registeredUnder.trim();
  }
  if (typeof this.cinOrRegNo === 'string') {
    this.cinOrRegNo = this.cinOrRegNo.trim().toUpperCase();
  }
  if (typeof this.pan === 'string') {
    this.pan = this.pan.trim().toUpperCase();
  }
  if (typeof this.tan === 'string') {
    this.tan = this.tan.trim().toUpperCase();
  }
  if (typeof this.gstin === 'string') {
    const cleanedGstin = this.gstin.trim().toUpperCase();
    this.gstin = cleanedGstin || undefined;
  }
  if (typeof this.pfRegistrationCode === 'string') {
    this.pfRegistrationCode = this.pfRegistrationCode.trim().toUpperCase();
  }
  if (typeof this.esicRegistrationCode === 'string') {
    this.esicRegistrationCode = this.esicRegistrationCode.trim().toUpperCase();
  }
  if (typeof this.professionalTaxNo === 'string') {
    this.professionalTaxNo = this.professionalTaxNo.trim().toUpperCase();
  }
  if (typeof this.officialEmail === 'string') {
    this.officialEmail = this.officialEmail.trim().toLowerCase();
  }
  if (typeof this.personalEmail === 'string') {
    this.personalEmail = this.personalEmail.trim().toLowerCase();
  }
  if (typeof this.mobile === 'string') {
    this.mobile = this.mobile.replace(/[\s\-()]/g, '').replace(/^(?:\+?91|0)/, '');
  }
  next();
});

export default mongoose.model('Fpo', fpoSchema);

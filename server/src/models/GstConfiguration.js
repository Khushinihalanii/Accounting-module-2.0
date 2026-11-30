import mongoose from 'mongoose';

const gstConfigurationSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    taxCode: {
      type: String,
      required: [true, 'Tax configuration code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Tax code cannot exceed 30 characters'],
    },
    taxName: {
      type: String,
      required: [true, 'Tax name is required'],
      trim: true,
      maxlength: [120, 'Tax name cannot exceed 120 characters'],
    },
    taxType: {
      type: String,
      enum: ['GST', 'Cess', 'Other'],
      default: 'GST',
    },
    gstRate: {
      type: Number,
      required: [true, 'GST rate is required'],
      min: [0, 'GST rate cannot be negative'],
      max: [100, 'GST rate cannot exceed 100'],
    },
    cgstRate: {
      type: Number,
      default: 0,
      min: [0, 'CGST rate cannot be negative'],
      max: [100, 'CGST rate cannot exceed 100'],
    },
    sgstRate: {
      type: Number,
      default: 0,
      min: [0, 'SGST rate cannot be negative'],
      max: [100, 'SGST rate cannot exceed 100'],
    },
    igstRate: {
      type: Number,
      default: 0,
      min: [0, 'IGST rate cannot be negative'],
      max: [100, 'IGST rate cannot exceed 100'],
    },
    cessRate: {
      type: Number,
      default: 0,
      min: [0, 'Cess rate cannot be negative'],
      max: [100, 'Cess rate cannot exceed 100'],
    },
    applicableFor: {
      type: String,
      enum: ['Both', 'Intrastate', 'Interstate'],
      default: 'Both',
    },
    hsnSacCode: {
      type: String,
      trim: true,
      default: '',
    },
    isRcmApplicable: {
      type: Boolean,
      default: false,
    },
    outputCgstLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    outputSgstLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    outputIgstLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    inputCgstLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    inputSgstLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    inputIgstLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    effectiveDate: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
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

gstConfigurationSchema.index({ companyId: 1, taxCode: 1 }, { unique: true });
gstConfigurationSchema.index({ companyId: 1, taxName: 1 });
gstConfigurationSchema.index({ companyId: 1, status: 1 });

const GstConfiguration = mongoose.model('GstConfiguration', gstConfigurationSchema);
export default GstConfiguration;

import mongoose from 'mongoose';
import { GODOWN_TYPES } from '../config/erpDropdowns.js';

const rentAgreementSchema = new mongoose.Schema(
  {
    fileName: { type: String, trim: true, maxlength: 200, default: '' },
    mimeType: { type: String, trim: true, maxlength: 100, default: '' },
    size: { type: Number, default: 0, min: 0 },
    dataUrl: { type: String, default: '' },
    uploadedAt: { type: Date, default: null },
  },
  { _id: false }
);

const warehouseSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Warehouse name is required'],
      trim: true,
      maxlength: [100, 'Warehouse name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Warehouse code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Warehouse code cannot exceed 30 characters'],
    },
    godownType: {
      type: String,
      trim: true,
      enum: {
        values: ['', ...GODOWN_TYPES],
        message: `Godown Type must be one of: ${GODOWN_TYPES.join(', ')}`,
      },
      default: '',
    },
    fpoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      default: null,
      index: true,
    },
    fpoCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [30, 'FPO code cannot exceed 30 characters'],
    },
    fpoName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'FPO name cannot exceed 200 characters'],
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
      maxlength: [100, 'Country cannot exceed 100 characters'],
    },
    state: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'State cannot exceed 100 characters'],
    },
    district: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'District cannot exceed 100 characters'],
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [12, 'Pin code cannot exceed 12 characters'],
    },
    migrationNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Migration note cannot exceed 500 characters'],
    },
    isRented: {
      type: Boolean,
      default: false,
    },
    rentAgreement: {
      type: rentAgreementSchema,
      default: null,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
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

warehouseSchema.index(
  { company: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

warehouseSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

warehouseSchema.index({ company: 1, branch: 1, status: 1 });

const Warehouse = mongoose.model('Warehouse', warehouseSchema);
export default Warehouse;

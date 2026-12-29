import mongoose from 'mongoose';
import { UOM_TYPES } from '../config/uomTypes.js';

const unitOfMeasurementSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'UOM name is required (e.g. Pieces, Boxes)'],
      trim: true,
      maxlength: [50, 'Name cannot exceed 50 characters'],
    },
    symbol: {
      type: String,
      required: [true, 'UOM symbol is required (e.g. PCS, BOX, KGS)'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Symbol cannot exceed 20 characters'],
    },
    code: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [30, 'UOM code cannot exceed 30 characters'],
      default: '',
    },
    // Empty for units saved before this field existed
    uomType: {
      type: String,
      enum: ['', ...UOM_TYPES],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Description cannot exceed 300 characters'],
    },
    // Standard conversion: 1 of this unit = conversionFactor of the base unit
    baseUom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UnitOfMeasurement',
      default: null,
    },
    conversionFactor: {
      type: Number,
      default: null,
    },
    // Decimal precision of quantities; 0 = whole numbers only
    decimalPlaces: {
      type: Number,
      default: 0,
      min: [0, 'Decimal places cannot be negative'],
      max: [4, 'Decimal places cannot exceed 4'],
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

unitOfMeasurementSchema.index(
  { company: 1, symbol: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

unitOfMeasurementSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $gt: '' } },
    collation: { locale: 'en', strength: 2 },
  }
);

unitOfMeasurementSchema.index({ company: 1, status: 1 });

const UnitOfMeasurement = mongoose.model('UnitOfMeasurement', unitOfMeasurementSchema);
export default UnitOfMeasurement;

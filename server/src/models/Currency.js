import mongoose from 'mongoose';

const currencySchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Currency code is required'],
      unique: true,
      trim: true,
      uppercase: true,
      match: [/^[A-Z]{3}$/, 'Currency code must be a 3-letter ISO 4217 code'],
    },
    name: {
      type: String,
      required: [true, 'Currency name is required'],
      trim: true,
      maxlength: [100, 'Currency name cannot exceed 100 characters'],
    },
    symbol: {
      type: String,
      required: [true, 'Currency symbol is required'],
      trim: true,
      maxlength: [16, 'Currency symbol cannot exceed 16 characters'],
    },
    decimalPrecision: {
      type: Number,
      min: 0,
      max: 4,
      default: 2,
    },
    wordAfterDecimal: {
      type: String,
      trim: true,
      default: 'Cents',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

currencySchema.index({ status: 1, name: 1 });
currencySchema.index({ symbol: 1 });

const Currency = mongoose.model('Currency', currencySchema);
export default Currency;

import mongoose from 'mongoose';

const { Schema } = mongoose;

export const DAILY_LOG_STATUSES = ['draft', 'pending_approval', 'approved'];
export const WATER_UNITS = ['Liters', 'Gallons', 'mL'];
export const TEMP_UNITS = ['C', 'F'];

/**
 * Breeder Daily Shed Performance Entry
 * Tracks daily mortality, culling, opening/closing live bird counts, water intake,
 * and shed temperature per Company, Shed, Flock, and Date.
 *
 * Collection name `breeder_daily_logs` aligns with BreederDashboardService
 * and BreederMasterService historical reference checks.
 */
const breederDailyLogSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    logNumber: {
      type: String,
      required: [true, 'Log number is required'],
      trim: true,
      uppercase: true,
    },
    logDate: {
      type: Date,
      required: [true, 'Date of entry is required'],
      index: true,
    },
    logDateKey: {
      type: String,
      required: [true, 'Date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date key must be in YYYY-MM-DD format'],
      index: true,
    },
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      required: [true, 'Shed reference is required'],
      index: true,
    },
    flock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      required: [true, 'Flock/Batch reference is required'],
      index: true,
    },
    openingFemale: {
      type: Number,
      required: [true, 'Opening female bird count is required'],
      min: [0, 'Opening female bird count cannot be negative'],
    },
    openingMale: {
      type: Number,
      required: [true, 'Opening male bird count is required'],
      min: [0, 'Opening male bird count cannot be negative'],
    },
    mortalityFemale: {
      type: Number,
      required: true,
      min: [0, 'Female mortality cannot be negative'],
      default: 0,
    },
    mortalityMale: {
      type: Number,
      required: true,
      min: [0, 'Male mortality cannot be negative'],
      default: 0,
    },
    cullingFemale: {
      type: Number,
      required: true,
      min: [0, 'Female culling cannot be negative'],
      default: 0,
    },
    cullingMale: {
      type: Number,
      required: true,
      min: [0, 'Male culling cannot be negative'],
      default: 0,
    },
    closingFemale: {
      type: Number,
      required: true,
      min: [0, 'Closing female bird count cannot be negative'],
    },
    closingMale: {
      type: Number,
      required: true,
      min: [0, 'Closing male bird count cannot be negative'],
    },
    waterIntake: {
      type: Number,
      min: [0, 'Water intake cannot be negative'],
      default: 0,
    },
    waterUnit: {
      type: String,
      enum: {
        values: WATER_UNITS,
        message: 'Water unit must be Liters, Gallons, or mL.',
      },
      default: 'Liters',
    },
    minTemp: {
      type: Number,
      default: null,
    },
    maxTemp: {
      type: Number,
      default: null,
    },
    tempUnit: {
      type: String,
      enum: {
        values: TEMP_UNITS,
        message: 'Temperature unit must be C or F.',
      },
      default: 'C',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: DAILY_LOG_STATUSES,
        message: 'Status must be draft, pending_approval, or approved.',
      },
      default: 'draft',
      index: true,
    },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'breeder_daily_logs',
  }
);

breederDailyLogSchema.index(
  { company: 1, shed: 1, flock: 1, logDateKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      shed: { $exists: true },
      logDateKey: { $type: 'string' },
    },
  }
);
breederDailyLogSchema.index(
  { company: 1, logNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      logNumber: { $type: 'string' },
    },
  }
);
breederDailyLogSchema.index({ company: 1, logDate: -1, status: 1 });
breederDailyLogSchema.index({ company: 1, shed: 1, logDate: -1 });
breederDailyLogSchema.index({ company: 1, flock: 1, logDate: -1 });

const BreederDailyLog = mongoose.model('BreederDailyLog', breederDailyLogSchema);

export default BreederDailyLog;

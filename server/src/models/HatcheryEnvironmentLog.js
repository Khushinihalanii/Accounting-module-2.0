import mongoose from 'mongoose';

const { Schema } = mongoose;

export const ENV_TURNING_STATUSES = [
  'Active / On',
  'Auto',
  'Manual',
  'Paused / Off',
  'Not Applicable',
];

/**
 * Hatchery Daily Machine Environment Log (Phase 3)
 * Captures environmental observations per Incubation Batch and Setter/Hatcher Machine
 * (multiple logs per day supported), comparing readings against configured
 * HatcheryIncubationSetting standards without hardcoding limits.
 */
const hatcheryEnvironmentLogSchema = new Schema(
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
      required: [true, 'Branch reference is required'],
      index: true,
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    machine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      required: [true, 'Machine reference is required'],
      index: true,
    },
    machinePhase: {
      type: String,
      enum: ['Setter', 'Hatcher'],
      required: true,
    },
    logDate: {
      type: Date,
      required: [true, 'Log date is required'],
      index: true,
    },
    logDateKey: {
      type: String,
      required: [true, 'Log date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Log date key must be YYYY-MM-DD'],
      index: true,
    },
    logTime: {
      type: String,
      required: [true, 'Log time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Log time must be in HH:mm format'],
    },
    dryBulbTemp: {
      type: Number,
      required: [true, 'Dry bulb temperature is required'],
    },
    tempUnit: {
      type: String,
      enum: ['C', 'F'],
      default: 'C',
    },
    wetBulbTemp: {
      type: Number,
      default: null,
    },
    humidityPct: {
      type: Number,
      required: [true, 'Wet bulb / relative humidity (%) is required'],
      min: [0, 'Humidity cannot be negative'],
      max: [100, 'Humidity cannot exceed 100%'],
    },
    turningStatus: {
      type: String,
      enum: ENV_TURNING_STATUSES,
      default: 'Auto',
    },
    turningFrequencyCount: {
      type: Number,
      min: [0, 'Turning count cannot be negative'],
      default: null,
    },
    airflowObservation: {
      type: String,
      trim: true,
      maxlength: [300, 'Airflow / damper observations cannot exceed 300 characters'],
      default: '',
    },
    co2Ppm: {
      type: Number,
      min: [0, 'CO2 PPM cannot be negative'],
      default: null,
    },
    recordedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Recorded By (Employee) is required'],
      index: true,
    },
    incubationSettingRef: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationSetting',
      default: null,
    },
    configuredTargetSnapshot: {
      targetTemp: { type: Number, default: null },
      minTemp: { type: Number, default: null },
      maxTemp: { type: Number, default: null },
      targetHumidityPct: { type: Number, default: null },
      minHumidityPct: { type: Number, default: null },
      maxHumidityPct: { type: Number, default: null },
      tempUnit: { type: String, default: 'C' },
      co2MaxPpm: { type: Number, default: null },
    },
    deviations: {
      hasDeviation: { type: Boolean, default: false },
      tempDeviation: { type: Number, default: null },
      humidityDeviation: { type: Number, default: null },
      flags: { type: [String], default: [] },
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'hatchery_environment_logs',
  }
);

hatcheryEnvironmentLogSchema.index({ company: 1, branch: 1, logDateKey: -1, logTime: -1 });
hatcheryEnvironmentLogSchema.index({ company: 1, batch: 1, logDateKey: -1 });

const HatcheryEnvironmentLog = mongoose.model(
  'HatcheryEnvironmentLog',
  hatcheryEnvironmentLogSchema
);
export default HatcheryEnvironmentLog;

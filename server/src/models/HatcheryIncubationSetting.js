import mongoose from 'mongoose';

const { Schema } = mongoose;

export const INCUBATION_TEMP_UNITS = ['C', 'F'];

const hatcheryIncubationSettingSchema = new Schema(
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
    settingCode: {
      type: String,
      required: [true, 'Setting code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Setting code cannot exceed 30 characters'],
    },
    settingName: {
      type: String,
      required: [true, 'Setting name is required'],
      trim: true,
      maxlength: [150, 'Setting name cannot exceed 150 characters'],
    },
    breed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederBreed',
      default: null,
      index: true,
    },
    tempUnit: {
      type: String,
      enum: INCUBATION_TEMP_UNITS,
      default: 'C',
    },
    setterTemperature: {
      type: Number,
      required: [true, 'Setter temperature is required'],
      min: [0, 'Setter temperature cannot be negative'],
    },
    setterTemperatureMin: {
      type: Number,
      default: null,
    },
    setterTemperatureMax: {
      type: Number,
      default: null,
    },
    hatcherTemperature: {
      type: Number,
      required: [true, 'Hatcher temperature is required'],
      min: [0, 'Hatcher temperature cannot be negative'],
    },
    hatcherTemperatureMin: {
      type: Number,
      default: null,
    },
    hatcherTemperatureMax: {
      type: Number,
      default: null,
    },
    setterHumidityPct: {
      type: Number,
      required: [true, 'Setter humidity (%) is required'],
      min: [1, 'Setter humidity must be greater than 0%'],
      max: [100, 'Setter humidity cannot exceed 100%'],
    },
    setterHumidityMinPct: {
      type: Number,
      min: [0, 'Minimum humidity cannot be negative'],
      max: [100, 'Minimum humidity cannot exceed 100%'],
      default: null,
    },
    setterHumidityMaxPct: {
      type: Number,
      min: [0, 'Maximum humidity cannot be negative'],
      max: [100, 'Maximum humidity cannot exceed 100%'],
      default: null,
    },
    hatcherHumidityPct: {
      type: Number,
      required: [true, 'Hatcher humidity (%) is required'],
      min: [1, 'Hatcher humidity must be greater than 0%'],
      max: [100, 'Hatcher humidity cannot exceed 100%'],
    },
    hatcherHumidityMinPct: {
      type: Number,
      min: [0, 'Minimum humidity cannot be negative'],
      max: [100, 'Minimum humidity cannot exceed 100%'],
      default: null,
    },
    hatcherHumidityMaxPct: {
      type: Number,
      min: [0, 'Maximum humidity cannot be negative'],
      max: [100, 'Maximum humidity cannot exceed 100%'],
      default: null,
    },
    turningIntervalMinutes: {
      type: Number,
      required: [true, 'Turning interval (minutes) is required'],
      min: [1, 'Turning interval must be at least 1 minute'],
      max: [1440, 'Turning interval cannot exceed 1440 minutes'],
    },
    turningFrequencyPerDay: {
      type: Number,
      min: [0, 'Turning frequency cannot be negative'],
      max: [144, 'Turning frequency cannot exceed 144 per day'],
      default: null,
    },
    turningAngleDegrees: {
      type: Number,
      min: [0, 'Turning angle cannot be negative'],
      max: [90, 'Turning angle cannot exceed 90 degrees'],
      default: null,
    },
    expectedCandlingDay: {
      type: Number,
      required: [true, 'Expected candling day is required'],
      min: [1, 'Expected candling day must be at least Day 1'],
      max: [60, 'Expected candling day cannot exceed Day 60'],
    },
    expectedTransferDay: {
      type: Number,
      required: [true, 'Expected transfer day is required'],
      min: [1, 'Expected transfer day must be at least Day 1'],
      max: [60, 'Expected transfer day cannot exceed Day 60'],
    },
    expectedHatchDay: {
      type: Number,
      required: [true, 'Expected hatch day is required'],
      min: [1, 'Expected hatch day must be at least Day 1'],
      max: [60, 'Expected hatch day cannot exceed Day 60'],
    },
    ventilationCo2MaxPpm: {
      type: Number,
      min: [0, 'CO2 max PPM cannot be negative'],
      default: null,
    },
    coolingProtocol: {
      type: String,
      trim: true,
      maxlength: [500, 'Cooling protocol cannot exceed 500 characters'],
      default: '',
    },
    fumigationProtocol: {
      type: String,
      trim: true,
      maxlength: [500, 'Fumigation protocol cannot exceed 500 characters'],
      default: '',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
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
    collection: 'hatchery_incubation_settings',
  }
);

hatcheryIncubationSettingSchema.index({ company: 1, settingCode: 1 }, { unique: true });
hatcheryIncubationSettingSchema.index(
  { company: 1, branch: 1, settingName: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
hatcheryIncubationSettingSchema.index({ company: 1, branch: 1, status: 1 });

const HatcheryIncubationSetting = mongoose.model(
  'HatcheryIncubationSetting',
  hatcheryIncubationSettingSchema
);
export default HatcheryIncubationSetting;

import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Breeder-Breed Standard Curve Master
 * Stores approved age-week expected performance standards per Breed Master.
 *
 * Primary Key: `_id` (exposed canonically via `curve_id`)
 * Foreign Key: `breed` (exposed canonically via `breed_master_id`, referencing existing `BreederBreed`)
 * Business Fields:
 *   `curve_id`, `breed_master_id`, `age_week`,
 *   `std_hdp_pct`, `std_hatchable_egg_pct`, `std_cum_mortality_pct`
 */
const breederBreedStandardCurveSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    curveCode: {
      type: String,
      required: [true, 'Curve ID is required'],
      trim: true,
      uppercase: true,
    },
    breed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederBreed',
      required: [true, 'Breed Master reference (breed_master_id) is required'],
      index: true,
    },
    ageWeek: {
      type: Number,
      required: [true, 'Age Week (age_week) is required'],
      min: [1, 'Age Week must be a positive integer (>= 1)'],
      validate: {
        validator: Number.isInteger,
        message: 'Age Week must be a whole integer >= 1.',
      },
    },
    stdHdpPct: {
      type: Number,
      required: [true, 'Standard HDP % (std_hdp_pct) is required'],
      min: [0, 'Standard HDP % must be between 0 and 100'],
      max: [100, 'Standard HDP % must be between 0 and 100'],
    },
    stdHatchableEggPct: {
      type: Number,
      required: [true, 'Standard Hatchable Egg % (std_hatchable_egg_pct) is required'],
      min: [0, 'Standard Hatchable Egg % must be between 0 and 100'],
      max: [100, 'Standard Hatchable Egg % must be between 0 and 100'],
    },
    stdCumMortalityPct: {
      type: Number,
      required: [true, 'Standard Cumulative Mortality % (std_cum_mortality_pct) is required'],
      min: [0, 'Standard Cumulative Mortality % must be between 0 and 100'],
      max: [100, 'Standard Cumulative Mortality % must be between 0 and 100'],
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
    collection: 'breeder_breed_standard_curves',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

breederBreedStandardCurveSchema.virtual('curve_id').get(function getCurveId() {
  return this.curveCode || (this._id ? this._id.toString() : undefined);
});

breederBreedStandardCurveSchema.virtual('breed_master_id').get(function getBreedMasterId() {
  if (!this.breed) return null;
  return this.breed._id ? this.breed._id.toString() : this.breed.toString();
});

breederBreedStandardCurveSchema.virtual('age_week').get(function getAgeWeek() {
  return this.ageWeek;
});

breederBreedStandardCurveSchema.virtual('std_hdp_pct').get(function getStdHdpPct() {
  return this.stdHdpPct;
});

breederBreedStandardCurveSchema.virtual('std_hatchable_egg_pct').get(function getStdHatchableEggPct() {
  return this.stdHatchableEggPct;
});

breederBreedStandardCurveSchema.virtual('std_cum_mortality_pct').get(function getStdCumMortalityPct() {
  return this.stdCumMortalityPct;
});

// Confirmed business rule: enforce unique approved standard curve row per Breed + Age Week
breederBreedStandardCurveSchema.index({ company: 1, curveCode: 1 }, { unique: true });
breederBreedStandardCurveSchema.index({ company: 1, breed: 1, ageWeek: 1 }, { unique: true });
breederBreedStandardCurveSchema.index({ company: 1, ageWeek: 1 });

const BreederBreedStandardCurve = mongoose.model(
  'BreederBreedStandardCurve',
  breederBreedStandardCurveSchema
);

export default BreederBreedStandardCurve;

import mongoose from 'mongoose';

const { Schema } = mongoose;

const weeklyStandardSchema = new Schema(
  {
    weekNumber: { type: Number, required: true, min: 1, max: 120 },
    stdHenDayPct: { type: Number, min: 0, max: 100, default: 0 },
    stdHatchingEggPct: { type: Number, min: 0, max: 100, default: 0 },
    stdMortalityPct: { type: Number, min: 0, max: 100, default: 0 },
    stdFeedGmsPerBird: { type: Number, min: 0, max: 1000, default: 0 },
    stdBodyWeightGms: { type: Number, min: 0, max: 20000, default: 0 },
  },
  { _id: false }
);

/**
 * Breeder Breed Master holding genetic strain definitions and weekly production targets.
 */
const breederBreedSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    breedCode: {
      type: String,
      required: [true, 'Breed code is required'],
      trim: true,
      uppercase: true,
    },
    breedName: {
      type: String,
      required: [true, 'Breed name is required'],
      trim: true,
    },
    speciesCategory: {
      type: String,
      enum: [
        'Parent Stock - Broiler',
        'Parent Stock - Layer',
        'Grandparent Stock',
        'Commercial Layer',
        'Other',
      ],
      default: 'Parent Stock - Broiler',
    },
    maleFemaleRatio: {
      type: Number,
      min: [0.01, 'Male:Female ratio must be positive'],
      max: 100,
      default: 10,
    },
    layStartWeek: {
      type: Number,
      min: 1,
      max: 60,
      default: 24,
    },
    peakLayWeek: {
      type: Number,
      min: 1,
      max: 80,
      default: 32,
    },
    depletionWeek: {
      type: Number,
      min: 10,
      max: 120,
      default: 68,
    },
    weeklyStandards: {
      type: [weeklyStandardSchema],
      default: [],
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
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
    collection: 'breeder_breeds',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

breederBreedSchema.virtual('breed_master_id').get(function getBreedMasterId() {
  return this._id ? this._id.toString() : undefined;
});

breederBreedSchema.index({ company: 1, breedCode: 1 }, { unique: true });
breederBreedSchema.index({ company: 1, status: 1 });

const BreederBreed = mongoose.model('BreederBreed', breederBreedSchema);

export default BreederBreed;

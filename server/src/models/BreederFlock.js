import mongoose from 'mongoose';

const { Schema } = mongoose;

export const BIRD_STAGES = ['Brooding', 'Growing', 'Layering'];

const stageTransitionSchema = new Schema(
  {
    stage: {
      type: String,
      enum: BIRD_STAGES,
      required: true,
    },
    previousStage: {
      type: String,
      enum: [...BIRD_STAGES, null],
      default: null,
    },
    effectiveDate: {
      type: Date,
      required: true,
    },
    effectiveDateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Effective date key must be YYYY-MM-DD'],
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const shedAllocationSchema = new Schema(
  {
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      required: true,
    },
    maleCount: { type: Number, min: 0, default: 0 },
    femaleCount: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

/**
 * Breeder-Flock / Batch Master
 * Maintains and tracks a parent bird flock/batch housed in a Breeder-Shed Master,
 * linked 1:1 to OperationalBatch ('Breeder Flock') and an ERP CostCentre
 * for biological WIP & flock-wise cost tracking.
 *
 * Canonical Business Fields:
 *   `flock_batch_id` (`flockCode`, unique PK business identifier),
 *   `shed_id` (`shed`, FK -> BreederShed),
 *   `breed_master_id` (`breed`, FK -> BreederBreed),
 *   `housing_date` (`placementDate`),
 *   `opening_female_count` (`openingFemaleCount`),
 *   `opening_male_count` (`openingMaleCount`),
 *   `lifecycle_phase` (`lifecycleStage`: Brooding / Growing / Laying),
 *   `batch_status` (`status`: Active / Closed)
 */
const breederFlockSchema = new Schema(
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
    flockCode: {
      type: String,
      required: [true, 'Flock Batch ID (flock_batch_id) is required'],
      trim: true,
      uppercase: true,
    },
    flockName: {
      type: String,
      required: [true, 'Flock name is required'],
      trim: true,
    },
    operationalBatch: {
      type: Schema.Types.ObjectId,
      ref: 'OperationalBatch',
      required: [true, 'OperationalBatch link is required'],
      unique: true,
    },
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      default: null,
      index: true,
    },
    breed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederBreed',
      required: [true, 'Breed Master reference (breed_master_id) is required'],
    },
    costCentre: {
      type: Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    hatchDate: {
      type: Date,
      default: null,
    },
    placementDate: {
      type: Date,
      required: [true, 'Housing date (housing_date) is required'],
    },
    openingMaleCount: {
      type: Number,
      min: [0, 'Opening male count cannot be negative'],
      default: 0,
    },
    openingFemaleCount: {
      type: Number,
      min: [0, 'Opening female count cannot be negative'],
      default: 0,
    },
    liveMaleCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    liveFemaleCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    currentSheds: {
      type: [shedAllocationSchema],
      default: [],
    },
    lifecycleStage: {
      type: String,
      enum: [
        'Brooding',
        'Growing',
        'Laying',
        'Chick / Brooding',
        'Pre-Lay',
        'Production / Laying',
        'Depleting',
        'Closed',
      ],
      default: 'Brooding',
    },
    birdStage: {
      type: String,
      enum: {
        values: BIRD_STAGES,
        message: 'Bird stage must be Brooding, Growing, or Layering.',
      },
      default: 'Brooding',
      index: true,
    },
    stageHistory: {
      type: [stageTransitionSchema],
      default: [],
    },
    closureDate: {
      type: Date,
      default: null,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'closed', 'inactive'],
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
    collection: 'breeder_flocks',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

breederFlockSchema.virtual('flock_batch_id').get(function getFlockBatchId() {
  return this.flockCode;
});

breederFlockSchema.virtual('bird_stage').get(function getBirdStage() {
  if (this.birdStage && BIRD_STAGES.includes(this.birdStage)) return this.birdStage;
  const ls = String(this.lifecycleStage || '');
  if (ls === 'Growing') return 'Growing';
  if (ls === 'Laying' || ls === 'Pre-Lay' || ls === 'Production / Laying' || ls === 'Depleting') {
    return 'Layering';
  }
  return 'Brooding';
});

breederFlockSchema.virtual('shed_id').get(function getShedId() {
  const ref = this.shed || this.currentSheds?.[0]?.shed;
  if (!ref) return null;
  return ref._id ? ref._id.toString() : ref.toString();
});

breederFlockSchema.virtual('breed_master_id').get(function getBreedMasterId() {
  if (!this.breed) return null;
  return this.breed._id ? this.breed._id.toString() : this.breed.toString();
});

breederFlockSchema.index({ company: 1, flockCode: 1 }, { unique: true });
breederFlockSchema.index({ company: 1, status: 1, lifecycleStage: 1 });

const BreederFlock = mongoose.model('BreederFlock', breederFlockSchema);

export default BreederFlock;

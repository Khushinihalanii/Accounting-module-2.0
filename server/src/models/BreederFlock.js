import mongoose from 'mongoose';

const { Schema } = mongoose;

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
 * Breeder Flock / Batch Master linked 1:1 to OperationalBatch ('Breeder Flock')
 * and a dedicated CostCentre for biological WIP & batch profitability costing.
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
      required: [true, 'Flock code is required'],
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
    breed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederBreed',
      required: [true, 'Breed reference is required'],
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
      required: [true, 'Placement date is required'],
    },
    openingMaleCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    openingFemaleCount: {
      type: Number,
      min: 0,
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
        'Chick / Brooding',
        'Growing',
        'Pre-Lay',
        'Production / Laying',
        'Depleting',
        'Closed',
      ],
      default: 'Chick / Brooding',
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
  }
);

breederFlockSchema.index({ company: 1, flockCode: 1 }, { unique: true });
breederFlockSchema.index({ company: 1, status: 1, lifecycleStage: 1 });

const BreederFlock = mongoose.model('BreederFlock', breederFlockSchema);

export default BreederFlock;

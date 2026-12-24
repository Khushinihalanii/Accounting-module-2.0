import mongoose from 'mongoose';

const { Schema } = mongoose;

export const INCUBATION_LIFECYCLE_STATUSES = [
  'Ready for Setting',
  'In Setter',
  'Candling Completed',
  'Ready for Transfer',
  'Transferred to Hatcher',
  'In Hatcher',
  'Pullout Completed',
  'Vaccination & Packing Completed',
  'Partially Dispatched',
  'DOC Dispatched',
];

const batchSourceSchema = new Schema(
  {
    eggGrading: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryEggGrading',
      required: true,
    },
    eggInward: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryEggInward',
      required: true,
    },
    eggsAllocated: {
      type: Number,
      required: true,
      min: [1, 'Allocated eggs must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Allocated eggs must be a positive whole integer.',
      },
    },
    breed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederBreed',
      default: null,
    },
    sourceFlock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      default: null,
    },
  },
  { _id: false }
);

const lifecycleEventSchema = new Schema(
  {
    fromStatus: {
      type: String,
      enum: [...INCUBATION_LIFECYCLE_STATUSES, null],
      default: null,
    },
    toStatus: {
      type: String,
      enum: INCUBATION_LIFECYCLE_STATUSES,
      required: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    referenceModel: {
      type: String,
      trim: true,
      default: '',
    },
    referenceId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: true }
);

/**
 * Central Hatchery Incubation Batch (Phase 3)
 * Single source of truth connecting Egg Grading/Inward -> Setter Loading ->
 * Environment Monitoring -> Candling & Fertility Audit -> Hatcher Transfer
 * (and Phase 4 Pullout/Packing/Dispatch in subsequent releases).
 * Integrated 1:1 with OperationalBatch ('Hatchery Batch') and CostCentre.
 */
const hatcheryIncubationBatchSchema = new Schema(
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
    batchNumber: {
      type: String,
      required: [true, 'Batch number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Batch number cannot exceed 40 characters'],
    },
    batchName: {
      type: String,
      trim: true,
      maxlength: [160, 'Batch name cannot exceed 160 characters'],
      default: '',
    },
    operationalBatch: {
      type: Schema.Types.ObjectId,
      ref: 'OperationalBatch',
      default: null,
      index: true,
    },
    costCentre: {
      type: Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
      index: true,
    },
    sources: {
      type: [batchSourceSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one eligible graded egg source is required for an incubation batch.',
      },
    },
    incubationSetting: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationSetting',
      default: null,
      index: true,
    },
    setterMachine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      required: [true, 'Planned / primary Setter machine is required'],
      index: true,
    },
    hatcherMachine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      default: null,
      index: true,
    },
    settingDate: {
      type: Date,
      required: [true, 'Setting date is required'],
      index: true,
    },
    settingDateKey: {
      type: String,
      required: [true, 'Setting date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Setting date key must be in YYYY-MM-DD format'],
      index: true,
    },
    settingTime: {
      type: String,
      trim: true,
      default: '08:00',
      match: [/^\d{2}:\d{2}$/, 'Setting time must be in HH:mm format'],
    },
    expectedCandlingDate: { type: Date, required: true },
    expectedCandlingDateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Expected candling date key must be YYYY-MM-DD'],
    },
    expectedTransferDate: { type: Date, required: true },
    expectedTransferDateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Expected transfer date key must be YYYY-MM-DD'],
    },
    expectedHatchDate: { type: Date, required: true },
    expectedHatchDateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Expected hatch date key must be YYYY-MM-DD'],
    },

    // Cumulative Reconciliation Counters
    totalEggsSet: {
      type: Number,
      required: true,
      min: [1, 'Total eggs set must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Total eggs set must be a positive whole integer.',
      },
    },
    eggsLoadedInSetter: { type: Number, default: 0, min: 0 },
    totalCandledEggs: { type: Number, default: 0, min: 0 },
    fertileEggs: { type: Number, default: 0, min: 0 },
    infertileClearEggs: { type: Number, default: 0, min: 0 },
    earlyDeadEggs: { type: Number, default: 0, min: 0 },
    rottenExplodedEggs: { type: Number, default: 0, min: 0 },
    fertilityPct: { type: Number, default: 0, min: 0, max: 100 },
    eggsTransferredToHatcher: { type: Number, default: 0, min: 0 },
    totalDocsDispatched: { type: Number, default: 0, min: 0 },

    lifecycleStatus: {
      type: String,
      enum: {
        values: INCUBATION_LIFECYCLE_STATUSES,
        message: 'Invalid incubation lifecycle status.',
      },
      default: 'Ready for Setting',
      index: true,
    },
    lifecycleHistory: {
      type: [lifecycleEventSchema],
      default: [],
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
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'hatchery_incubation_batches',
  }
);

hatcheryIncubationBatchSchema.index({ company: 1, batchNumber: 1 }, { unique: true });
hatcheryIncubationBatchSchema.index({ company: 1, branch: 1, settingDateKey: -1, lifecycleStatus: 1 });
hatcheryIncubationBatchSchema.index({ company: 1, 'sources.eggGrading': 1 });

const HatcheryIncubationBatch = mongoose.model(
  'HatcheryIncubationBatch',
  hatcheryIncubationBatchSchema
);
export default HatcheryIncubationBatch;

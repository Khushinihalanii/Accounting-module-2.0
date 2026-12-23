import mongoose from 'mongoose';

const { Schema } = mongoose;

const hatcheryPulloutSchema = new Schema(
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
    pulloutNumber: {
      type: String,
      required: [true, 'Pullout number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Pullout number cannot exceed 40 characters'],
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    hatcherMachine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      required: [true, 'Hatcher machine reference is required'],
      index: true,
    },
    pulloutDate: {
      type: Date,
      required: [true, 'Pullout date is required'],
      index: true,
    },
    pulloutDateKey: {
      type: String,
      required: [true, 'Pullout date key is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Pullout date key must be YYYY-MM-DD'],
    },
    pulloutTime: {
      type: String,
      required: [true, 'Pullout time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Pullout time must be in HH:mm format'],
    },
    operatorEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Pullout operator (Employee) is required'],
      index: true,
    },
    totalEggsSet: {
      type: Number,
      required: true,
      min: [1, 'Total eggs set must be at least 1'],
    },
    eggsTransferredToHatcher: {
      type: Number,
      required: true,
      min: [1, 'Eggs transferred to hatcher must be at least 1'],
    },
    totalChicksHathed: {
      type: Number,
      required: true,
      min: [0, 'Total chicks hatched cannot be negative'],
    },
    gradeASaleableDOCs: {
      type: Number,
      required: true,
      min: [0, 'Grade-A saleable DOCs cannot be negative'],
    },
    weakChicks: {
      type: Number,
      required: true,
      min: [0, 'Weak chicks cannot be negative'],
    },
    deformedChicks: {
      type: Number,
      required: true,
      min: [0, 'Deformed chicks cannot be negative'],
    },
    unhatchedEggs: {
      type: Number,
      required: true,
      min: [0, 'Unhatched eggs cannot be negative'],
    },
    rottenOrOtherWaste: {
      type: Number,
      required: true,
      min: [0, 'Rotten or other waste cannot be negative'],
    },
    hatchabilityPct: {
      type: Number,
      required: true,
      min: [0, 'Hatchability percentage cannot be negative'],
    },
    saleableDocPct: {
      type: Number,
      required: true,
      min: [0, 'Saleable DOC percentage cannot be negative'],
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
    collection: 'hatchery_pullouts',
  }
);

hatcheryPulloutSchema.index({ company: 1, pulloutNumber: 1 }, { unique: true });
hatcheryPulloutSchema.index({ company: 1, batch: 1 }, { unique: true });
hatcheryPulloutSchema.index({ company: 1, branch: 1, pulloutDateKey: -1 });

const HatcheryPullout = mongoose.model('HatcheryPullout', hatcheryPulloutSchema);

export default HatcheryPullout;

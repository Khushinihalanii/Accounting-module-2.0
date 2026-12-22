import mongoose from 'mongoose';

const { Schema } = mongoose;

export const HATCHERY_MACHINE_TYPES = ['Setter', 'Hatcher'];
export const HATCHERY_MACHINE_STATUSES = ['active', 'inactive'];

const hatcheryMachineSchema = new Schema(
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
    machineCode: {
      type: String,
      required: [true, 'Machine code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Machine code cannot exceed 30 characters'],
    },
    machineName: {
      type: String,
      required: [true, 'Machine name is required'],
      trim: true,
      maxlength: [120, 'Machine name cannot exceed 120 characters'],
    },
    machineType: {
      type: String,
      enum: {
        values: HATCHERY_MACHINE_TYPES,
        message: 'Machine type must be Setter or Hatcher.',
      },
      required: [true, 'Machine type is required'],
      index: true,
    },
    manufacturer: {
      type: String,
      trim: true,
      maxlength: [120, 'Manufacturer cannot exceed 120 characters'],
      default: '',
    },
    modelNumber: {
      type: String,
      trim: true,
      maxlength: [80, 'Model number cannot exceed 80 characters'],
      default: '',
    },
    serialNumber: {
      type: String,
      trim: true,
      maxlength: [80, 'Serial number cannot exceed 80 characters'],
      default: '',
    },
    installationDate: {
      type: Date,
      default: null,
    },
    eggCapacity: {
      type: Number,
      required: [true, 'Egg capacity is required'],
      min: [1, 'Egg capacity must be a positive integer'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Egg capacity must be a positive whole number.',
      },
    },
    trayCapacity: {
      type: Number,
      required: [true, 'Tray capacity is required'],
      min: [1, 'Tray capacity must be a positive integer'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Tray capacity must be a positive whole number.',
      },
    },
    eggsPerTray: {
      type: Number,
      min: [1, 'Eggs per tray must be a positive integer'],
      default: null,
    },
    trolleyCount: {
      type: Number,
      min: [0, 'Trolley count cannot be negative'],
      default: 0,
    },
    costCentre: {
      type: Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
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
        values: HATCHERY_MACHINE_STATUSES,
        message: 'Status must be active or inactive.',
      },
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
    collection: 'hatchery_machines',
  }
);

hatcheryMachineSchema.index({ company: 1, machineCode: 1 }, { unique: true });
hatcheryMachineSchema.index(
  { company: 1, branch: 1, machineName: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
hatcheryMachineSchema.index({ company: 1, branch: 1, machineType: 1, status: 1 });

const HatcheryMachine = mongoose.model('HatcheryMachine', hatcheryMachineSchema);
export default HatcheryMachine;

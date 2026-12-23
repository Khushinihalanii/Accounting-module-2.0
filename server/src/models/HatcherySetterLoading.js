import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Hatchery Setter Loading & Tray Allocation (Phase 3)
 * Records physical loading of eggs from a HatcheryIncubationBatch into an active Setter machine.
 */
const hatcherySetterLoadingSchema = new Schema(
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
    loadingNumber: {
      type: String,
      required: [true, 'Loading number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Loading number cannot exceed 40 characters'],
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    setterMachine: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryMachine',
      required: [true, 'Setter machine reference is required'],
      index: true,
    },
    loadingDate: {
      type: Date,
      required: [true, 'Loading date is required'],
      index: true,
    },
    loadingDateKey: {
      type: String,
      required: [true, 'Loading date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Loading date key must be YYYY-MM-DD'],
    },
    loadingTime: {
      type: String,
      required: [true, 'Loading time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Loading time must be in HH:mm format'],
    },
    trolleyCode: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [60, 'Trolley / rack reference cannot exceed 60 characters'],
      default: '',
    },
    traysLoaded: {
      type: Number,
      default: 0,
      min: [0, 'Trays loaded cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Trays loaded must be a non-negative whole integer.',
      },
    },
    eggsLoaded: {
      type: Number,
      required: [true, 'Loaded egg quantity is required'],
      min: [1, 'Loaded egg quantity must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Loaded egg quantity must be a positive whole integer.',
      },
    },
    operatorEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Assigned operator (Employee) is required'],
      index: true,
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
    collection: 'hatchery_setter_loadings',
  }
);

hatcherySetterLoadingSchema.index({ company: 1, loadingNumber: 1 }, { unique: true });
hatcherySetterLoadingSchema.index({ company: 1, branch: 1, loadingDateKey: -1 });
hatcherySetterLoadingSchema.index({ company: 1, batch: 1, createdAt: 1 });
hatcherySetterLoadingSchema.index({ company: 1, setterMachine: 1 });

const HatcherySetterLoading = mongoose.model('HatcherySetterLoading', hatcherySetterLoadingSchema);
export default HatcherySetterLoading;

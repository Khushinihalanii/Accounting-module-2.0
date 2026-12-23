import mongoose from 'mongoose';

const { Schema } = mongoose;

export const EGG_GRADING_STATUSES = ['draft', 'approved'];

function nonNegIntValidator(v) {
  return Number.isInteger(v) && v >= 0;
}

/**
 * Hatchery Egg Grading (Phase 3)
 * Grades accepted eggs from an approved HatcheryEggInward record into settable
 * and reject categories while preventing duplicate over-processing of an inward.
 */
const hatcheryEggGradingSchema = new Schema(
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
    gradingNumber: {
      type: String,
      required: [true, 'Grading number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Grading number cannot exceed 40 characters'],
    },
    eggInward: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryEggInward',
      required: [true, 'Approved Egg Inward reference is required'],
      index: true,
    },
    gradingDate: {
      type: Date,
      required: [true, 'Grading date is required'],
      index: true,
    },
    gradingDateKey: {
      type: String,
      required: [true, 'Grading date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Grading date key must be in YYYY-MM-DD format'],
      index: true,
    },
    totalEggsProcessed: {
      type: Number,
      required: [true, 'Total eggs processed is required'],
      min: [1, 'Total eggs processed must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Total eggs processed must be a positive whole integer.',
      },
    },
    settableEggs: {
      type: Number,
      required: [true, 'Suitable / settable eggs is required'],
      min: [0, 'Settable eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Settable eggs must be a non-negative integer.' },
    },
    crackedEggs: {
      type: Number,
      default: 0,
      min: [0, 'Cracked eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Cracked eggs must be a non-negative integer.' },
    },
    dirtyEggs: {
      type: Number,
      default: 0,
      min: [0, 'Dirty eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Dirty eggs must be a non-negative integer.' },
    },
    misshapenEggs: {
      type: Number,
      default: 0,
      min: [0, 'Misshapen eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Misshapen eggs must be a non-negative integer.' },
    },
    otherRejectedEggs: {
      type: Number,
      default: 0,
      min: [0, 'Other rejected eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Other rejected eggs must be a non-negative integer.' },
    },
    gradedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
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
        values: EGG_GRADING_STATUSES,
        message: 'Status must be draft or approved.',
      },
      default: 'draft',
      index: true,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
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
    collection: 'hatchery_egg_gradings',
  }
);

hatcheryEggGradingSchema.index({ company: 1, gradingNumber: 1 }, { unique: true });
hatcheryEggGradingSchema.index({ company: 1, branch: 1, gradingDateKey: -1, status: 1 });
hatcheryEggGradingSchema.index({ company: 1, eggInward: 1 });

const HatcheryEggGrading = mongoose.model('HatcheryEggGrading', hatcheryEggGradingSchema);
export default HatcheryEggGrading;

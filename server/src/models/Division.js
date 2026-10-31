import mongoose from 'mongoose';

const divisionSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Parent company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Division name is required'],
      trim: true,
      maxlength: [100, 'Division name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Division code is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Division code cannot exceed 20 characters'],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

divisionSchema.index({ company: 1, name: 1 }, { unique: true });
divisionSchema.index({ company: 1, code: 1 }, { unique: true });

const Division = mongoose.model('Division', divisionSchema);
export default Division;


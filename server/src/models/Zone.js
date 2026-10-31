import mongoose from 'mongoose';

const zoneSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Parent company reference is required'],
      index: true,
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Division',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Zone name is required'],
      trim: true,
      maxlength: [100, 'Zone name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Zone code is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Zone code cannot exceed 20 characters'],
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

zoneSchema.index({ company: 1, name: 1 }, { unique: true });
zoneSchema.index({ company: 1, code: 1 }, { unique: true });

const Zone = mongoose.model('Zone', zoneSchema);
export default Zone;


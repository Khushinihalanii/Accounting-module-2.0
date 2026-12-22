import mongoose from 'mongoose';

const fpoCounterSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      default: 'FPO_MASTER',
    },
    prefix: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'FPO',
    },
    currentSequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

export default mongoose.model('FpoCounter', fpoCounterSchema);

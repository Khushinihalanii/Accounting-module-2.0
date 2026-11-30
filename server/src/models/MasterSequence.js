import mongoose from 'mongoose';

const masterSequenceSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    scopeKey: {
      type: String,
      required: true,
      default: 'GLOBAL',
      trim: true,
      uppercase: true,
      maxlength: [64, 'Scope key cannot exceed 64 characters'],
    },
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      trim: true,
      index: true,
    },
    prefix: {
      type: String,
      required: true,
      default: 'MST',
      trim: true,
      uppercase: true,
      maxlength: [30, 'Prefix cannot exceed 30 characters'],
    },
    currentSequence: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Sequence number cannot be negative'],
    },
  },
  {
    timestamps: true,
  }
);

// Compound Unique Index: Independent sequence counter per company, scope (unit/global), entity type, and prefix
masterSequenceSchema.index(
  { companyId: 1, scopeKey: 1, entityType: 1, prefix: 1 },
  { unique: true }
);

const MasterSequence = mongoose.model('MasterSequence', masterSequenceSchema);
export default MasterSequence;

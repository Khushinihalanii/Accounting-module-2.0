import mongoose from 'mongoose';

const branchGroupSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Branch group name is required'],
      trim: true,
      maxlength: [100, 'Branch group name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [30, 'Branch group code cannot exceed 30 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    branches: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
      },
    ],
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index: A group name must be unique within a company
branchGroupSchema.index({ company: 1, name: 1 }, { unique: true });
branchGroupSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $gt: '' } },
    collation: { locale: 'en', strength: 2 },
  }
);
branchGroupSchema.index({ company: 1, status: 1 });
branchGroupSchema.index({ branches: 1 });

const BranchGroup = mongoose.model('BranchGroup', branchGroupSchema);
export default BranchGroup;

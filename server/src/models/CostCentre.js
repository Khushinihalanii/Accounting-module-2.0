import mongoose from 'mongoose';

const costCentreSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Cost centre name is required'],
      trim: true,
      maxlength: [120, 'Cost centre name cannot exceed 120 characters'],
    },
    code: {
      type: String,
      required: [true, 'Cost centre code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Cost centre code cannot exceed 30 characters'],
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCategory',
      required: [true, 'Cost category reference is required'],
      index: true,
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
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

// Compound unique index for code per company (case-insensitive collation)
costCentreSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

// Compound unique index for name per category and unit/branch in same company (case-insensitive collation)
costCentreSchema.index(
  { company: 1, category: 1, branch: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

// Filtering index
costCentreSchema.index({ company: 1, category: 1, status: 1 });
costCentreSchema.index({ company: 1, branch: 1, status: 1 });
costCentreSchema.index({ company: 1, parent: 1 });

const CostCentre = mongoose.model('CostCentre', costCentreSchema);
export default CostCentre;


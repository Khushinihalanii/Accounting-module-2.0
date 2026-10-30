import mongoose from 'mongoose';

const costCategorySchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Cost category name is required'],
      trim: true,
      maxlength: [100, 'Cost category name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Cost category code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Cost category code cannot exceed 30 characters'],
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

// Compound unique indexes per company (case-insensitive collation)
costCategorySchema.index(
  { company: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

costCategorySchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

const CostCategory = mongoose.model('CostCategory', costCategorySchema);
export default CostCategory;


import mongoose from 'mongoose';

const fpoBranchMappingSchema = new mongoose.Schema(
  {
    mapping_id: {
      type: String,
      required: [true, 'Mapping ID is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Mapping ID cannot exceed 30 characters'],
    },
    fpo_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      required: [true, 'FPO reference (fpo_id) is required'],
    },
    company_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference (company_id) is required'],
      index: true,
    },
    branch_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch reference (branch_id) is required'],
      index: true,
    },
    is_primary: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      required: true,
      default: 'active',
    },
    effective_from: {
      type: Date,
      required: [true, 'Effective From date is required'],
    },
    effective_to: {
      type: Date,
      default: null,
      validate: {
        validator: function validateDateRange(value) {
          if (!value || !this.effective_from) return true;
          return new Date(value).getTime() >= new Date(this.effective_from).getTime();
        },
        message: 'Effective To date must be on or after Effective From date.',
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [300, 'Notes cannot exceed 300 characters'],
      default: '',
    },
    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updated_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'fpo_branch_mappings',
    timestamps: true,
  }
);

// Unique business key
fpoBranchMappingSchema.index({ mapping_id: 1 }, { name: 'uniq_fbm_mapping_id', unique: true });

// Prevent duplicate active FPO–Branch mappings (does NOT restrict Branch-to-FPO cardinality)
fpoBranchMappingSchema.index(
  { fpo_id: 1, branch_id: 1 },
  {
    name: 'uniq_active_fpo_branch',
    unique: true,
    partialFilterExpression: { status: 'active' },
  }
);

// Guarantee at most ONE active Primary Branch per FPO at the database level
fpoBranchMappingSchema.index(
  { fpo_id: 1 },
  {
    name: 'uniq_active_fpo_primary',
    unique: true,
    partialFilterExpression: { status: 'active', is_primary: true },
  }
);

// Query & history indexes
fpoBranchMappingSchema.index({ company_id: 1, status: 1, branch_id: 1 });
fpoBranchMappingSchema.index({ fpo_id: 1, status: 1, effective_from: -1 });
fpoBranchMappingSchema.index({ branch_id: 1, status: 1 });

fpoBranchMappingSchema.pre('validate', function normalizeMapping(next) {
  if (typeof this.mapping_id === 'string') {
    this.mapping_id = this.mapping_id.trim().toUpperCase();
  }
  next();
});

export default mongoose.model('FpoBranchMapping', fpoBranchMappingSchema);

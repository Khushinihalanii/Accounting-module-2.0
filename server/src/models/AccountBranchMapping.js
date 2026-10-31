import mongoose from 'mongoose';

const accountBranchMappingSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    account: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Account (Ledger) reference is required'],
      index: true,
    },
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Division',
      default: null,
      index: true,
    },
    zone: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Zone',
      default: null,
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch reference is required'],
      index: true,
    },
    budgetApplicableToAll: {
      type: Boolean,
      default: false,
    },
    budget: {
      type: Number,
      default: 0,
      min: [0, 'Budget must be a non-negative amount'],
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

// Compound index: Unique account-branch mapping per company (prevent duplicate mapping)
accountBranchMappingSchema.index(
  { company: 1, account: 1, branch: 1 },
  { unique: true }
);

// Search & filter indexes
accountBranchMappingSchema.index({ company: 1, status: 1 });
accountBranchMappingSchema.index({ company: 1, division: 1 });
accountBranchMappingSchema.index({ company: 1, zone: 1 });

const AccountBranchMapping = mongoose.model('AccountBranchMapping', accountBranchMappingSchema);
export default AccountBranchMapping;


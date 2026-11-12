import mongoose from 'mongoose';
import { getAllRegisteredPermissions } from '../config/modulesRegistry.js';

export const SYSTEM_PERMISSIONS = getAllRegisteredPermissions();

// Safe default view permissions inherited by new/custom roles
export const SAFE_DEFAULT_PERMISSIONS = [
  'companies.read',
  'accounting_groups.read',
  'ledgers.read',
  'budgets.read',
  'interest_calculation.read',
  'credit_limits.read',
  'transactions.read',
  'reports.read',
  'voucher_types.read',
  'vouchers.read',
];

const roleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Role name is required'],
      trim: true,
      maxlength: [100, 'Role name cannot exceed 100 characters'],
    },
    key: {
      type: String,
      required: [true, 'Role key is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[a-z0-9_-]+$/, 'Role key must contain only lowercase alphanumeric characters, dashes, or underscores'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    permissions: {
      type: [
        {
          type: String,
          trim: true,
        },
      ],
      default: () => [...SAFE_DEFAULT_PERMISSIONS],
    },
    isSystem: {
      type: Boolean,
      default: false,
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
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

// Compound and auxiliary indexes
roleSchema.index({ company: 1, name: 1 });
roleSchema.index({ status: 1 });
roleSchema.index({ isSystem: 1 });

const Role = mongoose.model('Role', roleSchema);
export default Role;

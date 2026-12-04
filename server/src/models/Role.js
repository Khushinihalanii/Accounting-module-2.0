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
    code: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [40, 'Role code cannot exceed 40 characters'],
      default: '',
    },
    department: {
      type: String,
      trim: true,
      maxlength: [100, 'Department cannot exceed 100 characters'],
      default: '',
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
    specialPermissions: {
      type: [
        {
          type: String,
          trim: true,
        },
      ],
      default: () => [],
    },
    dataAccessScope: {
      type: {
        type: String,
        enum: ['own_records', 'assigned_records', 'own_branch', 'selected_branches', 'all_branches'],
        default: 'own_branch',
      },
      branchIds: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Branch',
        },
      ],
    },
    riskLevel: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      default: 'LOW',
    },
    highRiskCount: {
      type: Number,
      default: 0,
    },
    highRiskAcknowledged: {
      type: Boolean,
      default: false,
    },
    moduleTreeSelections: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    schemaVersion: {
      type: Number,
      default: 1,
    },
    permissionsVersion: {
      type: Number,
      default: 0,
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
roleSchema.index({ company: 1, status: 1 });
roleSchema.index({ company: 1, riskLevel: 1 });
roleSchema.index(
  { company: 1, code: 1 },
  { unique: true, partialFilterExpression: { code: { $type: 'string', $gt: '' } } }
);
roleSchema.index({ status: 1 });
roleSchema.index({ isSystem: 1 });
roleSchema.index({ company: 1, isSystem: 1 });

const Role = mongoose.model('Role', roleSchema);
export default Role;

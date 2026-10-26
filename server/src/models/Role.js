import mongoose from 'mongoose';

export const SYSTEM_PERMISSIONS = [
  'users.read',
  'users.create',
  'users.update',
  'users.disable',
  'roles.read',
  'roles.create',
  'roles.update',
  'roles.delete',
  'companies.read',
  'companies.create',
  'companies.update',
  'companies.archive',
  'groups.manage',
  'branches.manage',
  'transactions.read',
  'transactions.create',
  'transactions.update',
  'reports.read',
  'accounting_groups.read',
  'accounting_groups.create',
  'accounting_groups.update',
  'accounting_groups.delete',
  'ledgers.read',
  'ledgers.create',
  'ledgers.update',
  'ledgers.delete',
  'voucher_types.read',
  'voucher_types.create',
  'voucher_types.update',
  'voucher_types.delete',
  'vouchers.read',
  'vouchers.create',
  'vouchers.update',
  'vouchers.delete',
];

// Safe default view permissions inherited by new/custom roles
export const SAFE_DEFAULT_PERMISSIONS = [
  'companies.read',
  'accounting_groups.read',
  'ledgers.read',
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
          enum: SYSTEM_PERMISSIONS,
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

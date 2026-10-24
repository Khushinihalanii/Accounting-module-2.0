import Role, { SYSTEM_PERMISSIONS } from '../models/Role.js';
import User from '../models/User.js';
import { env } from '../config/env.js';

export const DEFAULT_ROLES = [
  {
    name: 'Super Admin',
    key: 'super_admin',
    description: 'Full administrative access across all companies, settings, and users',
    permissions: SYSTEM_PERMISSIONS,
    isSystem: true,
  },
  {
    name: 'Company Admin',
    key: 'company_admin',
    description: 'Administrative access for assigned companies and branches',
    permissions: [
      'companies.read',
      'companies.create',
      'companies.update',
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
    ],
    isSystem: true,
  },
  {
    name: 'Accountant',
    key: 'accountant',
    description: 'Operational accounting access for assigned companies',
    permissions: [
      'companies.read',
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
      'vouchers.read',
      'vouchers.create',
      'vouchers.update',
    ],
    isSystem: true,
  },
  {
    name: 'Viewer',
    key: 'viewer',
    description: 'Read-only access for assigned companies',
    permissions: [
      'companies.read',
      'transactions.read',
      'reports.read',
      'accounting_groups.read',
      'ledgers.read',
      'voucher_types.read',
      'vouchers.read',
    ],
    isSystem: true,
  },
];

export async function ensureDefaultRoles() {
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key });
    if (!existing) {
      await Role.create(def);
      console.log(`[Bootstrap] Created built-in role: ${def.name} (${def.key})`);
    } else if (existing.isSystem) {
      existing.permissions = def.permissions;
      await existing.save();
    }
  }
}

export async function hasSuperAdmin() {
  const superAdminRole = await Role.findOne({ key: 'super_admin' });
  if (!superAdminRole) return false;
  const count = await User.countDocuments({
    roles: superAdminRole._id,
    status: 'active',
  });
  return count > 0;
}

export async function bootstrapSuperAdmin({ name, email, password, setupKey }) {
  await ensureDefaultRoles();

  // Validate setup key
  if (!env.superAdminSetupKey) {
    throw new Error('SUPER_ADMIN_SETUP_KEY is not configured on the server.');
  }

  if (setupKey !== env.superAdminSetupKey) {
    throw new Error('Invalid Super Admin setup key.');
  }

  // Prevent re-initialization / privilege escalation if a Super Admin already exists
  const alreadyExists = await hasSuperAdmin();
  if (alreadyExists) {
    throw new Error('Super Admin account already exists. Setup endpoint is locked.');
  }

  if (!email || !password || !name) {
    throw new Error('Name, email, and password are required.');
  }

  const superAdminRole = await Role.findOne({ key: 'super_admin' });
  if (!superAdminRole) {
    throw new Error('Super Admin role could not be resolved.');
  }

  const user = new User({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash: password,
    roles: [superAdminRole._id],
    status: 'active',
  });

  await user.save();
  return user;
}

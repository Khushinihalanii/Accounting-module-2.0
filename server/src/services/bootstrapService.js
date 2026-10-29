import Role, { SYSTEM_PERMISSIONS } from '../models/Role.js';
import User from '../models/User.js';
import DeletedRole from '../models/DeletedRole.js';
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
  // Check for deleted roles to prevent recreating them on restart/seeding
  const deletedRecords = await DeletedRole.find({}, 'key');
  const deletedKeys = new Set(deletedRecords.map((d) => d.key));

  for (const def of DEFAULT_ROLES) {
    if (deletedKeys.has(def.key)) {
      continue; // Never recreate a role deleted by administrator
    }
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
    throw new Error('Invalid super admin setup key.');
  }

  // Ensure super_admin role exists
  let superAdminRole = await Role.findOne({ key: 'super_admin' });
  if (!superAdminRole) {
    superAdminRole = await Role.create({
      name: 'Super Admin',
      key: 'super_admin',
      description: 'Full administrative access across all companies, settings, and users',
      permissions: SYSTEM_PERMISSIONS,
      isSystem: true,
    });
  }

  // Check if super admin user already exists
  const existingUser = await User.findOne({ email: email.trim().toLowerCase() });
  if (existingUser) {
    throw new Error('A user with this email already exists.');
  }

  const superAdmin = new User({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash: password,
    roles: [superAdminRole._id],
    status: 'active',
  });

  await superAdmin.save();
  return superAdmin;
}

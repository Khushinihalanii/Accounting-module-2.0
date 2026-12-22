import crypto from 'crypto';
import mongoose from 'mongoose';
import Role from '../models/Role.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import AuditLog from '../models/AuditLog.js';
import { env } from '../config/env.js';
import {
  SUPER_ADMIN_PLATFORM_PERMISSIONS,
  getCompanyAdminDefaultPermissions,
} from '../config/modulesRegistry.js';

const EMAIL_RE = /^\S+@\S+\.\S+$/;

function generateSecureTemporaryPassword() {
  return `${crypto.randomBytes(12).toString('base64url')}A1!`;
}

export const DEFAULT_ROLES = [
  {
    name: 'Super Admin',
    key: 'super_admin',
    code: 'SUPER_ADMIN',
    department: 'Platform Administration',
    description:
      'Fixed platform-level administrator: manages companies, company groups, initial Company Admins, platform users, CRM, and System Settings. Restricted from company financial and operational modules.',
    permissions: SUPER_ADMIN_PLATFORM_PERMISSIONS,
    schemaVersion: 2,
    isSystem: true,
    company: null,
  },
];

export async function ensureDefaultRoles() {
  for (const def of DEFAULT_ROLES) {
    const existing = await Role.findOne({ key: def.key });
    if (!existing) {
      await Role.create(def);
      console.log(`[Bootstrap] Created fixed system role: ${def.name} (${def.key})`);
    } else if (existing.isSystem) {
      const currentSorted = [...(existing.permissions || [])].sort().join('|');
      const targetSorted = [...def.permissions].sort().join('|');
      const needsSync =
        existing.name !== def.name ||
        existing.code !== def.code ||
        existing.description !== def.description ||
        existing.schemaVersion !== 2 ||
        existing.company !== null ||
        existing.status !== 'active' ||
        currentSorted !== targetSorted;

      if (needsSync) {
        try {
          existing.name = def.name;
          existing.code = def.code;
          existing.description = def.description;
          existing.permissions = [...def.permissions];
          existing.schemaVersion = 2;
          existing.company = null;
          existing.status = 'active';
          await existing.save();
        } catch (err) {
          if (err?.name !== 'VersionError') {
            throw err;
          }
          const latest = await Role.findOne({ key: def.key });
          if (latest && latest.isSystem) {
            latest.name = def.name;
            latest.code = def.code;
            latest.description = def.description;
            latest.permissions = [...def.permissions];
            latest.schemaVersion = 2;
            latest.company = null;
            latest.status = 'active';
            await latest.save();
          }
        }
      }
    }
  }

  // Keep existing active companies' system Company Admin roles synced with latest ERP module registry
  if (mongoose.connection.readyState === 1) {
    const expectedCompanyAdminPerms = getCompanyAdminDefaultPermissions();
    const targetCompAdminSorted = [...expectedCompanyAdminPerms].sort().join('|');
    const existingCompAdminRoles = await Role.find({
      company: { $ne: null },
      isSystem: true,
      code: 'COMP_ADMIN',
      status: 'active',
    });
    for (const roleDoc of existingCompAdminRoles) {
      const currentSorted = [...(roleDoc.permissions || [])].sort().join('|');
      if (currentSorted !== targetCompAdminSorted) {
        roleDoc.permissions = [...expectedCompanyAdminPerms];
        roleDoc.schemaVersion = 2;
        await roleDoc.save();
      }
    }
  }
}

/**
 * Ensures each active company has its own dedicated fixed Company Admin system role.
 */
export async function ensureCompanyAdminRole(companyId, companyName = '', actorId = null) {
  if (!companyId) {
    throw new Error('companyId is required to create or fetch a Company Admin role.');
  }
  const cid = companyId.toString();
  const suffix = cid.slice(-6).toLowerCase();
  const expectedPerms = getCompanyAdminDefaultPermissions();

  const existing = await Role.findOne({
    company: companyId,
    isSystem: true,
    $or: [
      { code: 'COMP_ADMIN' },
      { key: { $regex: /_company_admin$/i } },
      { key: 'company_admin' },
    ],
  });

  if (existing) {
    // Keep system Company Admin permissions synchronized with active operational registry
    existing.name = 'Company Admin';
    existing.code = 'COMP_ADMIN';
    existing.permissions = expectedPerms;
    existing.schemaVersion = 2;
    existing.status = 'active';
    await existing.save();
    return existing;
  }

  let roleKey = `c_${suffix}_company_admin`;
  if (await Role.findOne({ key: roleKey })) {
    roleKey = `c_${cid.toLowerCase()}_company_admin`;
  }

  return Role.create({
    name: 'Company Admin',
    key: roleKey,
    code: 'COMP_ADMIN',
    department: 'Administration',
    description: `Fixed Company Admin role for ${companyName || 'company'} with full operational control within this company.`,
    permissions: expectedPerms,
    schemaVersion: 2,
    isSystem: true,
    status: 'active',
    company: companyId,
    createdBy: actorId || null,
  });
}

/**
 * Ensures one dedicated Company Admin account exists for an active company.
 * - Uses an existing verified company email when available without inventing emails.
 * - Keeps company status as 'pending_email' when no valid email exists.
 * - Stores only bcrypt-hashed passwords and flags newly generated temporary credentials with mustChangePassword = true.
 */
export async function provisionCompanyAdminForCompany({
  company,
  emailOverride = null,
  nameOverride = null,
  passwordOverride = null,
  requirePasswordChange = null,
  actorId = null,
  clientIp = '',
} = {}) {
  if (!company || !company._id) {
    throw new Error('Company document is required for Company Admin provisioning.');
  }

  const companyAdminRole = await ensureCompanyAdminRole(company._id, company.name, actorId);

  // Check if an active Company Admin already exists for this company (prevent duplicates)
  const existingAdmin = await User.findOne({
    assignedCompanies: company._id,
    roles: companyAdminRole._id,
    status: 'active',
  })
    .populate('roles', 'name key code isSystem company')
    .lean();

  if (existingAdmin) {
    if (company.adminSetupStatus !== 'provisioned' || company.adminSetupEmail !== existingAdmin.email) {
      await Company.updateOne(
        { _id: company._id },
        { $set: { adminSetupStatus: 'provisioned', adminSetupEmail: existingAdmin.email } }
      );
    }
    return {
      status: 'already_provisioned',
      companyAdminRole,
      user: existingAdmin,
      temporaryPassword: null,
    };
  }

  const candidateEmail = String(emailOverride || company.email || '')
    .trim()
    .toLowerCase();

  if (!candidateEmail || !EMAIL_RE.test(candidateEmail)) {
    await Company.updateOne(
      { _id: company._id },
      { $set: { adminSetupStatus: 'pending_email', adminSetupEmail: '' } }
    );
    await AuditLog.create({
      action: 'COMPANY_ADMIN_PENDING_EMAIL',
      targetType: 'Company',
      targetId: company._id,
      targetName: company.name,
      company: company._id,
      performedBy: actorId || null,
      ipAddress: clientIp || '',
      details: { reason: 'Valid company email unavailable; Company Admin provisioning marked pending.' },
    });
    return {
      status: 'pending_email',
      companyAdminRole,
      user: null,
      temporaryPassword: null,
    };
  }

  // Ensure no duplicate email collision across accounts
  const emailTaken = await User.findOne({ email: candidateEmail }).select('_id email').lean();
  if (emailTaken) {
    await Company.updateOne(
      { _id: company._id },
      { $set: { adminSetupStatus: 'pending_email', adminSetupEmail: '' } }
    );
    return {
      status: 'email_conflict',
      companyAdminRole,
      user: null,
      temporaryPassword: null,
      conflictEmail: candidateEmail,
    };
  }

  const isTempGenerated = !passwordOverride;
  const plainPassword = passwordOverride || generateSecureTemporaryPassword();
  const mustChangePassword =
    requirePasswordChange !== null && requirePasswordChange !== undefined
      ? Boolean(requirePasswordChange)
      : true;

  const createdAdmin = new User({
    name: String(nameOverride || `${company.name} Admin`).trim().slice(0, 100),
    email: candidateEmail,
    passwordHash: plainPassword,
    roles: [companyAdminRole._id],
    assignedCompanies: [company._id],
    allBranchesAccess: true,
    dataAccessScope: 'all_branches',
    mustChangePassword,
    status: 'active',
  });
  await createdAdmin.save();

  await Company.updateOne(
    { _id: company._id },
    {
      $set: {
        email: company.email || candidateEmail,
        adminSetupStatus: 'provisioned',
        adminSetupEmail: candidateEmail,
      },
    }
  );

  await AuditLog.create({
    action: 'COMPANY_ADMIN_PROVISIONED',
    targetType: 'User',
    targetId: createdAdmin._id,
    targetName: createdAdmin.name,
    company: company._id,
    performedBy: actorId || null,
    ipAddress: clientIp || '',
    details: {
      email: candidateEmail,
      mustChangePassword,
      generatedTemporaryCredentials: isTempGenerated,
    },
  });

  const populated = await User.findById(createdAdmin._id).populate('roles', 'name key code isSystem company');

  return {
    status: 'provisioned',
    companyAdminRole,
    user: populated,
    temporaryPassword: isTempGenerated ? plainPassword : null,
  };
}

export const CANONICAL_SUPER_ADMIN_EMAIL = 'admin@fids.local';
export const CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL = 'Admin@fids.local';

export async function hasSuperAdmin() {
  const superAdminRole = await Role.findOne({ key: 'super_admin' }).select('_id').lean();
  if (!superAdminRole) return false;
  return Boolean(await User.exists({ roles: superAdminRole._id }));
}

export async function bootstrapSuperAdmin({ name, email, password, setupKey }) {
  await ensureDefaultRoles();

  if (!env.superAdminSetupKey) {
    throw new Error('SUPER_ADMIN_SETUP_KEY is not configured on the server.');
  }

  const suppliedDigest = crypto.createHash('sha256').update(String(setupKey || '')).digest();
  const expectedDigest = crypto.createHash('sha256').update(String(env.superAdminSetupKey)).digest();
  if (!crypto.timingSafeEqual(suppliedDigest, expectedDigest)) {
    throw new Error('Invalid super admin setup key.');
  }

  if (await hasSuperAdmin()) {
    throw new Error('Super Admin account already exists. Only one Super Admin account is permitted.');
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (normalizedEmail !== CANONICAL_SUPER_ADMIN_EMAIL) {
    throw new Error(`Only the canonical Super Admin email (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) is permitted.`);
  }

  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Super Admin password must be at least 8 characters long.');
  }

  const superAdminRole = await Role.findOne({ key: 'super_admin' });
  if (!superAdminRole) {
    throw new Error('Super Admin system role is unavailable.');
  }

  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    throw new Error('A user with this email already exists.');
  }

  const superAdmin = new User({
    name: String(name || 'Super Administrator').trim(),
    email: normalizedEmail,
    passwordHash: password,
    roles: [superAdminRole._id],
    assignedCompanies: [],
    status: 'active',
  });

  await superAdmin.save();
  return superAdmin;
}

import fs from 'fs/promises';
import path from 'path';
import Role from '../models/Role.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import AuditLog from '../models/AuditLog.js';
import { ensureDefaultRoles, ensureCompanyAdminRole, provisionCompanyAdminForCompany } from './bootstrapService.js';
import { getCompanyAdminDefaultPermissions } from '../config/modulesRegistry.js';

/**
 * Safely migrates legacy global RBAC roles (company_admin, accountant, viewer) into
 * the strict two-system-role architecture (Global Super Admin + per-company Company Admin),
 * preserving every existing user's effective access within their assigned company.
 */
export async function runRbacRedesignMigration({ backupDir = null } = {}) {
  const report = {
    backupPath: null,
    companiesEnsured: [],
    migratedUsers: [],
    removedLegacySystemRoles: [],
    warnings: [],
  };

  // 1. Optional JSON backup of users, roles, companies before mutating
  if (backupDir) {
    await fs.mkdir(backupDir, { recursive: true });
    const [companies, roles, users] = await Promise.all([
      Company.find({}).lean(),
      Role.find({}).lean(),
      User.find({}).select('+passwordHash').lean(),
    ]);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupDir, `rbac-pre-migration-${stamp}.json`);
    await fs.writeFile(
      backupFile,
      JSON.stringify({ timestamp: new Date().toISOString(), companies, roles, users }, null, 2),
      'utf8'
    );
    report.backupPath = backupFile;
  }

  // 2. Ensure Super Admin fixed system role with strict platform-only permissions
  await ensureDefaultRoles();
  const superAdminRole = await Role.findOne({ key: 'super_admin' });

  // 3. Ensure EVERY active company has its own dedicated fixed Company Admin role
  const allCompanies = await Company.find({ status: { $ne: 'archived' } });
  const companyAdminRoleByCompany = new Map();

  for (const company of allCompanies) {
    const adminRole = await ensureCompanyAdminRole(company._id, company.name);
    companyAdminRoleByCompany.set(company._id.toString(), adminRole);
    report.companiesEnsured.push({
      companyId: company._id.toString(),
      companyName: company.name,
      companyAdminRoleId: adminRole._id.toString(),
      companyAdminRoleKey: adminRole.key,
    });
  }

  // 4. Locate legacy global built-in roles (company: null, isSystem: true, key != 'super_admin')
  const legacyGlobalRoles = await Role.find({
    company: null,
    isSystem: true,
    key: { $ne: 'super_admin' },
  });

  const legacyById = new Map(legacyGlobalRoles.map((r) => [r._id.toString(), r]));

  // Cache/helper to get or create company-scoped non-system custom role for legacy accountant/viewer
  async function resolveCompanyCustomRoleFromLegacy(legacyRole, companyId) {
    const cid = companyId.toString();
    const companyDoc = allCompanies.find((c) => c._id.toString() === cid);
    const compSuffix = cid.slice(-6).toLowerCase();

    // Check if an equivalent non-system custom role already exists for this company
    let target = await Role.findOne({
      company: companyId,
      isSystem: false,
      name: new RegExp(`^${legacyRole.name}$`, 'i'),
    });

    if (target) {
      // Ensure the migrated user doesn't lose permissions they previously had from the legacy template
      const merged = Array.from(new Set([...(target.permissions || []), ...(legacyRole.permissions || [])]));
      // Strip super-admin-only permissions just in case
      const allowedCompAdminSet = new Set(getCompanyAdminDefaultPermissions());
      target.permissions = merged.filter((p) => allowedCompAdminSet.has(p));
      await target.save();
      return target;
    }

    const slug = legacyRole.key.replace(/[^a-z0-9_-]+/g, '_').toLowerCase();
    let newKey = `c_${compSuffix}_${slug}`;
    let counter = 1;
    while (await Role.findOne({ key: newKey })) {
      newKey = `c_${compSuffix}_${slug}_${counter++}`;
    }

    const allowedCompAdminSet = new Set(getCompanyAdminDefaultPermissions());
    const safePerms = (legacyRole.permissions || []).filter((p) => allowedCompAdminSet.has(p));

    target = await Role.create({
      name: legacyRole.name,
      key: newKey,
      code: legacyRole.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 20),
      department: 'Finance & Accounts',
      description: `Company-specific custom ${legacyRole.name} role for ${companyDoc?.name || 'company'} (migrated from legacy global role).`,
      permissions: safePerms.length > 0 ? safePerms : ['companies.read'],
      dataAccessScope: legacyRole.dataAccessScope || { type: 'own_branch', branchIds: [] },
      riskLevel: 'LOW',
      highRiskAcknowledged: true,
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: companyId,
    });

    return target;
  }

  // 5. Inspect all users and migrate any references to legacy global roles or cross-company mismatched custom roles
  const users = await User.find({}).populate('roles');

  for (const user of users) {
    const userRoleDocs = (user.roles || []).filter(Boolean);
    const isSuper = userRoleDocs.some((r) => r.key === 'super_admin');
    if (isSuper) {
      // Super Admin must have empty assignedCompanies or stay strictly platform-scoped
      if (Array.isArray(user.assignedCompanies) && user.assignedCompanies.length > 0) {
        user.assignedCompanies = [];
        await user.save();
        report.migratedUsers.push({
          email: user.email,
          action: 'cleared_assigned_companies_for_super_admin',
        });
      }
      continue;
    }

    const userCompanyIds = (user.assignedCompanies || []).map((c) => c.toString());
    const primaryCompanyId = userCompanyIds[0] || null;
    if (!primaryCompanyId) {
      report.warnings.push(`User ${user.email} has no assignedCompanies and is not super_admin.`);
      continue;
    }

    let changed = false;
    const nextRoleIds = [];

    for (const r of userRoleDocs) {
      const rid = r._id.toString();
      if (legacyById.has(rid)) {
        const legacy = legacyById.get(rid);
        if (legacy.key === 'company_admin') {
          const perCompAdmin = companyAdminRoleByCompany.get(primaryCompanyId);
          if (perCompAdmin) {
            nextRoleIds.push(perCompAdmin._id.toString());
            changed = true;
            report.migratedUsers.push({
              email: user.email,
              fromRole: `${legacy.name} (${legacy._id})`,
              toRole: `${perCompAdmin.name} (${perCompAdmin._id}, company=${primaryCompanyId})`,
            });
          } else {
            nextRoleIds.push(rid);
          }
        } else {
          const customRole = await resolveCompanyCustomRoleFromLegacy(legacy, primaryCompanyId);
          nextRoleIds.push(customRole._id.toString());
          changed = true;
          report.migratedUsers.push({
            email: user.email,
            fromRole: `${legacy.name} (${legacy._id})`,
            toRole: `${customRole.name} [Custom] (${customRole._id}, company=${primaryCompanyId})`,
          });
        }
      } else if (r.company && !userCompanyIds.includes(r.company.toString())) {
        // Fix any cross-company custom role assignment by finding/cloning equivalent custom role in user's own company
        const localRole = await resolveCompanyCustomRoleFromLegacy(r, primaryCompanyId);
        nextRoleIds.push(localRole._id.toString());
        changed = true;
        report.migratedUsers.push({
          email: user.email,
          fromRole: `Cross-company ${r.name} (company=${r.company})`,
          toRole: `Company-scoped ${localRole.name} (${localRole._id}, company=${primaryCompanyId})`,
        });
      } else {
        nextRoleIds.push(rid);
      }
    }

    if (changed) {
      user.roles = Array.from(new Set(nextRoleIds));
      await user.save();
    }
  }

  // 6. Archive / deactivate obsolete role templates (never destructively delete if still referenced)
  for (const legacy of legacyGlobalRoles) {
    const remainingRefs = await User.countDocuments({ roles: legacy._id });
    if (remainingRefs === 0) {
      await Role.findByIdAndUpdate(legacy._id, {
        $set: {
          status: 'inactive',
          isSystem: false,
          description: `[ARCHIVED OBSOLETE ROLE TEMPLATE] ${legacy.description || ''}`.trim(),
        },
      });
      await Role.findByIdAndDelete(legacy._id);
      report.removedLegacySystemRoles.push({
        id: legacy._id.toString(),
        name: legacy.name,
        key: legacy.key,
      });
    } else {
      await Role.findByIdAndUpdate(legacy._id, {
        $set: {
          status: 'inactive',
          isSystem: false,
          description: `[ARCHIVED OBSOLETE ROLE TEMPLATE] ${legacy.description || ''}`.trim(),
        },
      });
      report.warnings.push(`Archived obsolete role template ${legacy.name} (${remainingRefs} user reference(s) preserved).`);
    }
  }

  // 7. Inspect Company Admin provisioning for every active company without inventing fake emails
  report.companyAdminProvisioning = [];
  for (const company of allCompanies) {
    const prov = await provisionCompanyAdminForCompany({ company });
    report.companyAdminProvisioning.push({
      companyId: company._id.toString(),
      companyName: company.name,
      status: prov.status,
      adminEmail: prov.user?.email || null,
    });
  }

  // 7. Record migration in AuditLog
  const actorId = (await User.findOne({ roles: superAdminRole?._id }).select('_id').lean())?._id || null;
  if (actorId) {
    await AuditLog.create({
      action: 'RBAC_ARCHITECTURE_MIGRATED',
      targetType: 'System',
      targetId: superAdminRole?._id || null,
      targetName: 'RBAC Two-Role Architecture Redesign',
      performedBy: actorId,
      details: report,
    });
  }

  return report;
}

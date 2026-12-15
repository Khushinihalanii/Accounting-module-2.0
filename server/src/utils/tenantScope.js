import {
  SYSTEM_PERMISSIONS,
} from '../models/Role.js';
import {
  ERP_MODULES,
  FINANCIAL_ACCOUNTING_MODULE_IDS,
  BREEDER_MODULE_IDS,
  PLANNED_MODULE_IDS,
  SUPER_ADMIN_ONLY_MODULES,
  SUPER_ADMIN_ONLY_PERMISSIONS,
  SUPER_ADMIN_PLATFORM_PERMISSIONS,
  isModuleEnabledForCompany,
  isComingSoonExecutablePermission,
  expandEffectivePermissions,
} from '../config/modulesRegistry.js';

const SUPER_ADMIN_PERM_SET = new Set(SUPER_ADMIN_ONLY_PERMISSIONS);
const SUPER_ADMIN_MOD_SET = new Set(SUPER_ADMIN_ONLY_MODULES);
const SUPER_ADMIN_PLATFORM_SET = new Set(SUPER_ADMIN_PLATFORM_PERMISSIONS);

export function resolveAssignedCompanyIds(user) {
  if (!user || !Array.isArray(user.assignedCompanies)) return [];
  return user.assignedCompanies
    .map((c) => (typeof c === 'object' && c !== null ? (c._id || c).toString() : String(c)))
    .filter(Boolean);
}

export function getRequestedCompanyId(req) {
  const raw =
    req.params?.companyId ||
    req.body?.companyId ||
    req.body?.company ||
    req.query?.companyId ||
    req.headers?.['x-company-id'];
  if (!raw || raw === 'null' || raw === 'undefined' || raw === 'all') {
    return null;
  }
  return String(raw).trim();
}

export function isRoleDocCompanyAdmin(roleDoc) {
  if (!roleDoc) return false;
  const key = String(roleDoc.key || '').toLowerCase();
  const code = String(roleDoc.code || '').toUpperCase();
  return (
    key === 'company_admin' ||
    key.endsWith('_company_admin') ||
    (Boolean(roleDoc.isSystem) && code === 'COMP_ADMIN')
  );
}

export function isUserDocSuperAdmin(userDoc) {
  if (!userDoc || !Array.isArray(userDoc.roles)) return false;
  return userDoc.roles.some((r) => r && r.key === 'super_admin' && r.status !== 'inactive');
}

export function isRoleDocSupervisor(roleDoc) {
  if (!roleDoc || roleDoc.status === 'inactive') return false;
  const key = String(roleDoc.key || '').trim().toLowerCase();
  const code = String(roleDoc.code || '').trim().toUpperCase();
  const name = String(roleDoc.name || '').trim();
  return (
    key === 'supervisor' ||
    key.startsWith('supervisor_') ||
    key.endsWith('_supervisor') ||
    code === 'SUPERVISOR' ||
    /\bsupervisor\b/i.test(name)
  );
}

export function isUserDocBreederSupervisor(userDoc) {
  if (!userDoc || userDoc.status !== 'active' || isUserDocSuperAdmin(userDoc)) {
    return false;
  }
  return (userDoc.roles || []).some((r) => isRoleDocSupervisor(r));
}

export const BREEDER_REQUIRED_READ_PERMISSIONS = [
  'breeder_masters.read',
  'breeder_sheds.read',
  'breeder_flocks.read',
  'breeder_production.read',
  'breeder_egg_grading.read',
  'breeder_vaccination.read',
  'breeder_dispatch.read',
  'breeder_reports.read',
];

/**
 * Resolves the verified Breeder-specific active role from assigned Role documents
 * regardless of role order in User.roles.
 * Returns null unless the user is active, NOT Super Admin, holds an active Supervisor role,
 * and possesses at least one Breeder module permission.
 */
export function resolveBreederApplicationRole(userDoc, effectivePermissions = []) {
  if (!userDoc || userDoc.status !== 'active' || isUserDocSuperAdmin(userDoc)) {
    return null;
  }

  const activeRoles = (userDoc.roles || []).filter((r) => r && r.status !== 'inactive');
  const supervisorRoles = activeRoles.filter((r) => isRoleDocSupervisor(r));
  if (supervisorRoles.length === 0) {
    return null;
  }

  const effPermSet = new Set(effectivePermissions || []);
  const hasRequiredBreederPerm =
    BREEDER_REQUIRED_READ_PERMISSIONS.some((p) => {
      if (effPermSet.has(`-${p}`)) return false;
      const [mod] = p.split('.');
      return effPermSet.has(p) || effPermSet.has(`${mod}.manage`);
    }) ||
    BREEDER_MODULE_IDS.some((modId) =>
      Array.from(effPermSet).some((p) => p.startsWith(`${modId}.`))
    );

  if (!hasRequiredBreederPerm) {
    return null;
  }

  // Prefer the Supervisor role that directly holds breeder_* permissions if multiple Supervisor roles exist
  const preferredSupervisor =
    supervisorRoles.find(
      (r) => Array.isArray(r.permissions) && r.permissions.some((p) => p.startsWith('breeder_'))
    ) || supervisorRoles[0];

  return {
    id: preferredSupervisor._id,
    name: preferredSupervisor.name || 'Supervisor',
    key: preferredSupervisor.key || 'supervisor',
    code: preferredSupervisor.code || 'SUPERVISOR',
    activeRole: 'Supervisor',
    displayLabel: 'SUPERVISOR',
  };
}

/**
 * Resolves the Accounting ERP active role from assigned Role documents without letting
 * a co-assigned Breeder Supervisor role shadow an Accounting/Admin role regardless of order.
 */
export function resolveAccountingApplicationRole(userDoc) {
  if (!userDoc) return null;
  if (isUserDocSuperAdmin(userDoc)) {
    return {
      id: null,
      name: 'Super Admin',
      key: 'super_admin',
      code: 'SUPER_ADMIN',
      activeRole: 'Super Admin',
      displayLabel: 'Super Admin',
    };
  }

  const activeRoles = (userDoc.roles || []).filter((r) => r && r.status !== 'inactive');
  if (activeRoles.length === 0) return null;

  const accountingPermSet = new Set(
    FINANCIAL_ACCOUNTING_MODULE_IDS.flatMap((m) => [
      `${m}.read`,
      `${m}.create`,
      `${m}.update`,
      `${m}.manage`,
    ])
  );
  const nonSupervisorRoles = activeRoles.filter((r) => !isRoleDocSupervisor(r));
  const chosen =
    nonSupervisorRoles.find(
      (r) => Array.isArray(r.permissions) && r.permissions.some((p) => accountingPermSet.has(p))
    ) ||
    nonSupervisorRoles[0] ||
    activeRoles[0];

  return {
    id: chosen._id,
    name: chosen.name || 'Staff',
    key: chosen.key || '',
    code: chosen.code || '',
    activeRole: chosen.name || 'Staff',
    displayLabel: chosen.name || 'Staff',
  };
}

export function isUserDocCompanyAdmin(userDoc, permissions = []) {
  if (!userDoc || isUserDocSuperAdmin(userDoc)) return false;
  const hasCompanyAdminRole = (userDoc.roles || []).some(
    (r) => r && r.status !== 'inactive' && isRoleDocCompanyAdmin(r)
  );
  if (hasCompanyAdminRole) return true;
  return permissions.includes('users.create') || permissions.includes('roles.create');
}

export function getRoleTier(roleDoc) {
  if (!roleDoc) return 'custom';
  if (roleDoc.key === 'super_admin') return 'super_admin';
  if (isRoleDocCompanyAdmin(roleDoc)) return 'company_admin';
  return 'custom';
}

export function validateAndFilterPermissionsForActor({
  permissions = [],
  isSuperAdmin = false,
  userPermissions = [],
  company = null,
  systemSettings = null,
  enforceComingSoonLock = false,
}) {
  const uniqueRequested = Array.from(new Set(permissions.filter((p) => typeof p === 'string')));
  const invalid = uniqueRequested.filter((p) => !SYSTEM_PERMISSIONS.includes(p));

  if (invalid.length > 0) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      message: `Invalid permissions specified: ${invalid.join(', ')}`,
      cleaned: [],
    };
  }

  if (isSuperAdmin) {
    return { valid: true, cleaned: uniqueRequested };
  }

  const actorPermSet = new Set(userPermissions || []);
  const restrictedModules = new Set(
    systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings', 'crm']
  );
  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  const superAdminOnlyViolations = [];
  const restrictedViolations = [];
  const comingSoonViolations = [];
  const ceilingViolations = [];
  const disabledModuleViolations = [];
  const privilegeEscalationViolations = [];

  for (const perm of uniqueRequested) {
    const [modId] = perm.split('.');

    if (SUPER_ADMIN_PERM_SET.has(perm) || SUPER_ADMIN_MOD_SET.has(modId)) {
      superAdminOnlyViolations.push(perm);
      continue;
    }

    if (restrictedModules.has(modId) && perm !== 'companies.read') {
      restrictedViolations.push(perm);
      continue;
    }

    if (enforceComingSoonLock && isComingSoonExecutablePermission(perm)) {
      comingSoonViolations.push(perm);
      continue;
    }

    if (!isModuleEnabledForCompany(modId, company, systemSettings)) {
      disabledModuleViolations.push(perm);
      continue;
    }

    if (ceilingSet && !ceilingSet.has(perm)) {
      ceilingViolations.push(perm);
      continue;
    }

    if (!actorPermSet.has(perm)) {
      privilegeEscalationViolations.push(perm);
    }
  }

  if (superAdminOnlyViolations.length > 0) {
    return {
      valid: false,
      code: 'FORBIDDEN',
      message: `Privilege escalation detected: Restricted Super Admin permissions cannot be granted (${superAdminOnlyViolations.join(', ')}).`,
      cleaned: [],
    };
  }

  if (restrictedViolations.length > 0) {
    return {
      valid: false,
      code: 'FORBIDDEN',
      message: `Privilege escalation detected: Restricted system module permissions cannot be granted (${restrictedViolations.join(', ')}).`,
      cleaned: [],
    };
  }

  if (comingSoonViolations.length > 0) {
    return {
      valid: false,
      code: 'MODULE_UNAVAILABLE',
      message: `Coming Soon modules do not allow executable permissions: ${comingSoonViolations.join(', ')}.`,
      cleaned: [],
    };
  }

  if (disabledModuleViolations.length > 0) {
    return {
      valid: false,
      code: 'MODULE_DISABLED',
      message: `Cannot grant permissions for modules disabled in this company: ${disabledModuleViolations.join(', ')}`,
      cleaned: [],
    };
  }

  if (ceilingViolations.length > 0) {
    return {
      valid: false,
      code: 'CEILING_EXCEEDED',
      message: `Requested permissions exceed company permission ceiling: ${ceilingViolations.join(', ')}`,
      cleaned: [],
    };
  }

  if (privilegeEscalationViolations.length > 0) {
    return {
      valid: false,
      code: 'FORBIDDEN',
      message: `Privilege escalation detected: You cannot delegate permissions you do not possess (${privilegeEscalationViolations.join(', ')}).`,
      cleaned: [],
    };
  }

  return { valid: true, cleaned: uniqueRequested };
}

export function clipPermissionsForContext({
  permissions = [],
  isSuperAdmin = false,
  userPermissions = [],
  company = null,
  systemSettings = null,
}) {
  if (isSuperAdmin) return Array.from(new Set(permissions));

  const actorSet = new Set(userPermissions || []);
  const restrictedModules = new Set(
    systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings', 'crm']
  );
  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  return Array.from(new Set(permissions)).filter((perm) => {
    const [modId] = perm.split('.');
    if (SUPER_ADMIN_PERM_SET.has(perm) || SUPER_ADMIN_MOD_SET.has(modId)) return false;
    if (restrictedModules.has(modId) && perm !== 'companies.read') return false;
    if (isComingSoonExecutablePermission(perm)) return false;
    if (!isModuleEnabledForCompany(modId, company, systemSettings)) return false;
    if (ceilingSet && !ceilingSet.has(perm)) return false;
    return actorSet.has(perm);
  });
}

export function enforceEffectivePermissionsCeiling({
  permissions = [],
  isSuperAdmin = false,
  company = null,
  systemSettings = null,
  enforceComingSoonLock = false,
}) {
  if (isSuperAdmin) {
    // Super Admin receives strictly platform administration permissions; never operational/financial access
    return Array.from(new Set(permissions.filter((perm) => SUPER_ADMIN_PLATFORM_SET.has(perm))));
  }

  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  return Array.from(new Set(permissions)).filter((perm) => {
    if (perm === 'companies.manage') return false;
    if (perm === 'companies.create') return true;
    if (SUPER_ADMIN_PERM_SET.has(perm)) return false;
    const [modId] = perm.split('.');
    if (SUPER_ADMIN_MOD_SET.has(modId)) return false;
    if (enforceComingSoonLock && isComingSoonExecutablePermission(perm)) return false;
    if (company && !isModuleEnabledForCompany(modId, company, systemSettings)) return false;
    if (ceilingSet && !ceilingSet.has(perm)) return false;
    return true;
  });
}

const DATA_SCOPE_PRIORITY = {
  own_records: 1,
  assigned_records: 2,
  own_branch: 3,
  selected_branches: 4,
  all_branches: 5,
};

/**
 * Deterministic permission, role, and data-scope aggregation for an authenticated user.
 * Mandatory deny rules (-permission in permissionOverrides) ALWAYS override positive grants.
 */
export function aggregateUserAuthorization({ user, company = null, systemSettings = null }) {
  const revokedPermissions = new Set();
  const expandedSet = new Set();
  let isSuperAdmin = false;
  let hasActiveRole = false;
  let resolvedRoleScope = null;
  const scopedBranchIds = new Set();

  if (Array.isArray(user?.roles)) {
    for (const role of user.roles) {
      if (!role || role.status === 'inactive') continue;
      hasActiveRole = true;
      if (role.key === 'super_admin') {
        isSuperAdmin = true;
      }

      const rolePerms = Array.isArray(role.permissions) ? role.permissions : [];
      const isV2 = Number(role.schemaVersion || 1) >= 2;
      const expandedRolePerms = expandEffectivePermissions(rolePerms, {
        legacyAliasExpand: !isV2,
      });
      expandedRolePerms.forEach((p) => expandedSet.add(p));

      const rawRoleScope = role.dataAccessScope || role._doc?.dataAccessScope;
      const rScope = rawRoleScope?.type;
      if (rScope && DATA_SCOPE_PRIORITY[rScope]) {
        if (!resolvedRoleScope || DATA_SCOPE_PRIORITY[rScope] > DATA_SCOPE_PRIORITY[resolvedRoleScope]) {
          resolvedRoleScope = rScope;
        }
      }
      if (Array.isArray(rawRoleScope?.branchIds)) {
        rawRoleScope.branchIds.forEach((bid) => scopedBranchIds.add(bid.toString()));
      }
    }
  }

  const positiveOverrides = [];
  if (Array.isArray(user?.permissionOverrides)) {
    for (const p of user.permissionOverrides) {
      if (typeof p !== 'string') continue;
      const trimmed = p.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('-')) {
        revokedPermissions.add(trimmed.slice(1).trim());
      } else {
        positiveOverrides.push(trimmed);
      }
    }
  }

  if (positiveOverrides.length > 0) {
    expandEffectivePermissions(positiveOverrides, { legacyAliasExpand: true }).forEach((p) =>
      expandedSet.add(p)
    );
  }

  // Mandatory deny wins over any role or override grant
  const sourceList = isSuperAdmin ? SUPER_ADMIN_PLATFORM_PERMISSIONS : Array.from(expandedSet);
  const unclipped = sourceList.filter((p) => !revokedPermissions.has(p));

  const effectivePermissions = enforceEffectivePermissionsCeiling({
    permissions: unclipped,
    isSuperAdmin,
    company,
    systemSettings,
  });

  // Resolve final data access scope
  const hasSupervisorRole = !isSuperAdmin && isUserDocBreederSupervisor(user);
  const userScopeOverride = user?.dataAccessScope;
  let dataAccessScope =
    userScopeOverride && userScopeOverride !== 'role_default'
      ? userScopeOverride
      : resolvedRoleScope || (user?.allBranchesAccess || hasSupervisorRole ? 'all_branches' : 'own_branch');

  if (isSuperAdmin) {
    dataAccessScope = 'own_records';
  }

  const canAccessAllBranches =
    !isSuperAdmin &&
    (hasSupervisorRole ||
      user?.allBranchesAccess === true ||
      dataAccessScope === 'all_branches' ||
      (user?.allBranchesAccess !== false &&
        (effectivePermissions.includes('companies.manage') ||
          effectivePermissions.includes('branches.manage'))));

  return {
    isSuperAdmin,
    hasActiveRole,
    revokedPermissions: Array.from(revokedPermissions),
    effectivePermissions,
    dataAccessScope,
    roleScopedBranchIds: Array.from(scopedBranchIds),
    canAccessAllBranches: Boolean(canAccessAllBranches),
  };
}

export function getClientIp(req) {
  return (
    req.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.ip ||
    req.socket?.remoteAddress ||
    ''
  );
}

export function buildNavigationModuleAccess({
  isSuperAdmin = false,
  isBreederSupervisor = false,
  userPermissions = [],
  company = null,
  systemSettings = null,
}) {
  const permSet = new Set(userPermissions || []);

  // Super Admin has access strictly to platform administration modules (System Settings & CRM),
  // never to Financial Accounting or company operational modules.
  const hasAnyFinPerm =
    !isSuperAdmin &&
    FINANCIAL_ACCOUNTING_MODULE_IDS.some((modId) =>
      Array.from(permSet).some((p) => p.startsWith(`${modId}.`))
    );

  const finEnabled =
    !isSuperAdmin &&
    isModuleEnabledForCompany('financial_accounting', company, systemSettings);

  const hasAnyBreederPerm =
    !isSuperAdmin &&
    isBreederSupervisor &&
    BREEDER_MODULE_IDS.some((modId) =>
      Array.from(permSet).some((p) => p.startsWith(`${modId}.`))
    );
  const breederEnabled =
    !isSuperAdmin &&
    isModuleEnabledForCompany('breeder', company, systemSettings);

  const result = {
    financial_accounting: {
      visible: finEnabled && hasAnyFinPerm,
      enabled: finEnabled,
      comingSoon: false,
    },
    breeder: {
      visible: breederEnabled && hasAnyBreederPerm,
      enabled: breederEnabled,
      comingSoon: false,
    },
    system_settings: {
      visible: isSuperAdmin,
      enabled: isSuperAdmin,
      comingSoon: false,
    },
  };

  for (const modId of PLANNED_MODULE_IDS) {
    const modDef = ERP_MODULES.find((m) => m.id === modId);
    if (modId === 'crm') {
      const crmEnabled = Boolean(systemSettings?.crmConfig?.enabled ?? true);
      result.crm = {
        visible: isSuperAdmin,
        enabled: isSuperAdmin && crmEnabled,
        comingSoon: Boolean(modDef?.comingSoon ?? true),
      };
      continue;
    }

    if (isSuperAdmin) {
      result[modId] = {
        visible: false,
        enabled: false,
        comingSoon: Boolean(modDef?.comingSoon ?? true),
      };
      continue;
    }

    const enabled = isModuleEnabledForCompany(modId, company, systemSettings);
    const hasAccess =
      permSet.has(`${modId}.read`) ||
      permSet.has(`${modId}.manage`) ||
      Array.from(permSet).some((p) => p.startsWith(`${modId}.`));

    result[modId] = {
      visible: enabled && hasAccess,
      enabled,
      comingSoon: Boolean(modDef?.comingSoon ?? true),
    };
  }

  return result;
}

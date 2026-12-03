import {
  SYSTEM_PERMISSIONS,
} from '../models/Role.js';
import {
  ERP_MODULES,
  FINANCIAL_ACCOUNTING_MODULE_IDS,
  PLANNED_MODULE_IDS,
  SUPER_ADMIN_ONLY_MODULES,
  SUPER_ADMIN_ONLY_PERMISSIONS,
  isModuleEnabledForCompany,
} from '../config/modulesRegistry.js';

const SUPER_ADMIN_PERM_SET = new Set(SUPER_ADMIN_ONLY_PERMISSIONS);
const SUPER_ADMIN_MOD_SET = new Set(SUPER_ADMIN_ONLY_MODULES);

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

export function isUserDocSuperAdmin(userDoc) {
  if (!userDoc || !Array.isArray(userDoc.roles)) return false;
  return userDoc.roles.some((r) => r && r.key === 'super_admin' && r.status !== 'inactive');
}

export function isUserDocCompanyAdmin(userDoc, permissions = []) {
  if (!userDoc || isUserDocSuperAdmin(userDoc)) return false;
  const hasCompanyAdminRole = (userDoc.roles || []).some(
    (r) => r && r.key === 'company_admin' && r.status !== 'inactive'
  );
  if (hasCompanyAdminRole) return true;
  return permissions.includes('users.create') || permissions.includes('roles.create');
}

export function getRoleTier(roleDoc) {
  if (!roleDoc) return 'custom';
  if (roleDoc.key === 'super_admin') return 'super_admin';
  if (roleDoc.key === 'company_admin') return 'company_admin';
  return 'custom';
}

export function validateAndFilterPermissionsForActor({
  permissions = [],
  isSuperAdmin = false,
  userPermissions = [],
  company = null,
  systemSettings = null,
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
    systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings']
  );
  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  const superAdminOnlyViolations = [];
  const restrictedViolations = [];
  const ceilingViolations = [];
  const disabledModuleViolations = [];
  const privilegeEscalationViolations = [];

  for (const perm of uniqueRequested) {
    const [modId] = perm.split('.');

    if (SUPER_ADMIN_PERM_SET.has(perm) || SUPER_ADMIN_MOD_SET.has(modId)) {
      superAdminOnlyViolations.push(perm);
      continue;
    }

    if (restrictedModules.has(modId) && !['companies.read', 'companies.update'].includes(perm)) {
      restrictedViolations.push(perm);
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
    systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings']
  );
  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  return Array.from(new Set(permissions)).filter((perm) => {
    const [modId] = perm.split('.');
    if (SUPER_ADMIN_PERM_SET.has(perm) || SUPER_ADMIN_MOD_SET.has(modId)) return false;
    if (restrictedModules.has(modId) && !['companies.read', 'companies.update'].includes(perm)) return false;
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
}) {
  if (isSuperAdmin) {
    return Array.from(new Set([...permissions, '*']));
  }

  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  return Array.from(new Set(permissions)).filter((perm) => {
    if (SUPER_ADMIN_PERM_SET.has(perm)) return false;
    const [modId] = perm.split('.');
    if (SUPER_ADMIN_MOD_SET.has(modId)) return false;
    if (company && !isModuleEnabledForCompany(modId, company, systemSettings)) return false;
    if (ceilingSet && !ceilingSet.has(perm)) return false;
    return true;
  });
}

export function buildNavigationModuleAccess({
  isSuperAdmin = false,
  userPermissions = [],
  company = null,
  systemSettings = null,
}) {
  const permSet = new Set(userPermissions || []);

  const hasAnyFinPerm =
    isSuperAdmin ||
    FINANCIAL_ACCOUNTING_MODULE_IDS.some((modId) =>
      Array.from(permSet).some((p) => p.startsWith(`${modId}.`))
    );

  const finEnabled =
    isSuperAdmin ||
    isModuleEnabledForCompany('financial_accounting', company, systemSettings);

  const result = {
    financial_accounting: {
      visible: finEnabled && hasAnyFinPerm,
      enabled: finEnabled,
      comingSoon: false,
    },
    system_settings: {
      visible: isSuperAdmin,
      enabled: true,
      comingSoon: false,
    },
  };

  for (const modId of PLANNED_MODULE_IDS) {
    const modDef = ERP_MODULES.find((m) => m.id === modId);
    const enabled = isModuleEnabledForCompany(modId, company, systemSettings);
    const hasAccess =
      isSuperAdmin ||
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

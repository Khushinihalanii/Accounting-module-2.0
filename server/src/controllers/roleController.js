import mongoose from 'mongoose';
import Role, { SYSTEM_PERMISSIONS } from '../models/Role.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import DeletedRole from '../models/DeletedRole.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import { ROLE_TEMPLATES, getTemplatePermissions } from '../config/roleTemplates.js';
import {
  getPermissionsRegistryPayload,
  getHighLevelPermissionsRegistryPayload,
  getModuleTreeRegistryPayload,
  resolveModuleAssignmentsToPermissions,
  getAllRegisteredPermissions,
  computeRoleRiskProfile,
} from '../config/modulesRegistry.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  resolveAssignedCompanyIds,
  getRequestedCompanyId,
  isUserDocSuperAdmin,
  getRoleTier,
  validateAndFilterPermissionsForActor,
  clipPermissionsForContext,
  getClientIp,
} from '../utils/tenantScope.js';

const VALID_DATA_SCOPES = [
  'own_records',
  'assigned_records',
  'own_branch',
  'selected_branches',
  'all_branches',
];

async function runWithTransactionIfSupported(fn) {
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const res = await fn(session);
    await session.commitTransaction();
    return res;
  } catch (err) {
    if (session && session.inTransaction()) {
      await session.abortTransaction().catch(() => { });
    }
    const msg = String(err?.message || '');
    if (
      msg.includes('Transaction numbers are only allowed on a replica set') ||
      msg.includes('does not support transactions')
    ) {
      return await fn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => { });
    }
  }
}

async function normalizeAndValidateDataScope(rawScope, targetCompanyId, req) {
  if (!rawScope) {
    return { valid: true, value: { type: 'own_branch', branchIds: [] } };
  }
  const scopeType =
    typeof rawScope === 'string' ? rawScope : rawScope.type || 'own_branch';
  if (!VALID_DATA_SCOPES.includes(scopeType)) {
    return { valid: false, status: 400, code: 'VALIDATION_ERROR', message: `Invalid dataAccessScope: ${scopeType}` };
  }

  if (scopeType === 'all_branches' && !req.isSuperAdmin && !req.canAccessAllBranches) {
    return {
      valid: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Privilege escalation detected: You cannot grant all-branches scope without all-branches authority.',
    };
  }

  const branchIds = Array.isArray(rawScope.branchIds)
    ? Array.from(new Set(rawScope.branchIds.map((b) => String((b && b._id) || b)).filter(Boolean)))
    : [];

  if (scopeType === 'selected_branches' && branchIds.length > 0) {
    for (const bid of branchIds) {
      if (!mongoose.Types.ObjectId.isValid(bid)) {
        return { valid: false, status: 400, code: 'VALIDATION_ERROR', message: `Invalid branch ID in scope: ${bid}` };
      }
    }
    const branches = await Branch.find({ _id: { $in: branchIds } }).select('company').lean();
    if (branches.length !== branchIds.length) {
      return { valid: false, status: 400, code: 'VALIDATION_ERROR', message: 'One or more branches in dataAccessScope do not exist.' };
    }
    if (targetCompanyId && branches.some((b) => b.company.toString() !== targetCompanyId.toString())) {
      return {
        valid: false,
        status: 403,
        code: 'FORBIDDEN',
        message: 'Cross-company branch denied: Scoped branches must belong to the role company.',
      };
    }
  }

  return {
    valid: true,
    value: {
      type: scopeType,
      branchIds: scopeType === 'selected_branches' ? branchIds : [],
    },
  };
}

function escapeRegex(string) {
  return string.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}

function slugifyRoleName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function resolveContextCompanyAndSettings(req, explicitCompanyId = null) {
  const settings = await getOrCreateGlobalSettings();
  const assignedIds = resolveAssignedCompanyIds(req.user);
  let targetCompanyId = explicitCompanyId || getRequestedCompanyId(req);

  if (!req.isSuperAdmin) {
    if (targetCompanyId && !assignedIds.includes(targetCompanyId.toString())) {
      return {
        forbidden: true,
        message: 'Cross-company access denied: You are not assigned to this company.',
      };
    }
    if (!targetCompanyId && assignedIds.length > 0) {
      targetCompanyId = assignedIds[0];
    }
  }

  let company = null;
  if (targetCompanyId && mongoose.Types.ObjectId.isValid(targetCompanyId)) {
    company = await Company.findById(targetCompanyId)
      .select('name enabledModules permissionCeilings')
      .lean();
  }

  return {
    forbidden: false,
    settings,
    company,
    targetCompanyId: company ? company._id.toString() : null,
    assignedIds,
  };
}

/**
 * Returns dynamic permissions and module registry scoped to actor & company policy
 */
export async function getPermissionsRegistry(req, res, next) {
  try {
    const ctx = await resolveContextCompanyAndSettings(req);
    if (ctx.forbidden) {
      return errorResponse(res, ctx.message, 'FORBIDDEN', 403);
    }

    const modules = req.isSuperAdmin
      ? getPermissionsRegistryPayload()
      : getPermissionsRegistryPayload({
        isSuperAdmin: false,
        userPermissions: req.userPermissions,
        company: ctx.company,
        systemSettings: ctx.settings,
      });

    const highLevelModules = getHighLevelPermissionsRegistryPayload(
      req.isSuperAdmin
        ? null
        : {
          isSuperAdmin: false,
          userPermissions: req.userPermissions,
          company: ctx.company,
          systemSettings: ctx.settings,
        }
    );

    const treePayload = getModuleTreeRegistryPayload(
      req.isSuperAdmin
        ? null
        : {
          isSuperAdmin: false,
          userPermissions: req.userPermissions,
          company: ctx.company,
          systemSettings: ctx.settings,
        }
    );

    const companyBranches = ctx.targetCompanyId
      ? await Branch.find({ company: ctx.targetCompanyId, status: { $ne: 'inactive' } })
        .select('name code city isPrimary isHeadOffice')
        .sort({ isPrimary: -1, name: 1 })
        .lean()
      : [];

    const allPermissions = req.isSuperAdmin
      ? getAllRegisteredPermissions()
      : Array.from(new Set(highLevelModules.flatMap((m) => m.allPermissions || [])));

    const templates = req.isSuperAdmin
      ? ROLE_TEMPLATES
      : ROLE_TEMPLATES.map((t) => ({
        ...t,
        permissions: clipPermissionsForContext({
          permissions: t.permissions,
          isSuperAdmin: false,
          userPermissions: req.userPermissions,
          company: ctx.company,
          systemSettings: ctx.settings,
        }),
      }));

    return successResponse(res, {
      modules,
      highLevelModules,
      moduleTree: treePayload.moduleTree,
      specialOperations: treePayload.specialOperations,
      companyBranches,
      allPermissions,
      totalModules: highLevelModules.length,
      totalPermissions: allPermissions.length,
      templates,
      companyPolicy: ctx.company
        ? {
          companyId: ctx.company._id,
          companyName: ctx.company.name,
          enabledModules: ctx.company.enabledModules,
          permissionCeilings: ctx.company.permissionCeilings,
        }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Returns predefined role templates policy
 */
export async function getRoleTemplates(req, res, next) {
  try {
    const ctx = await resolveContextCompanyAndSettings(req);
    if (ctx.forbidden) {
      return errorResponse(res, ctx.message, 'FORBIDDEN', 403);
    }

    const templates = req.isSuperAdmin
      ? ROLE_TEMPLATES
      : ROLE_TEMPLATES.map((t) => ({
        ...t,
        permissions: clipPermissionsForContext({
          permissions: t.permissions,
          isSuperAdmin: false,
          userPermissions: req.userPermissions,
          company: ctx.company,
          systemSettings: ctx.settings,
        }),
      }));

    return successResponse(res, { templates });
  } catch (err) {
    next(err);
  }
}

/**
 * List roles accessible to current user with strict company isolation & scoped user counts
 */
export async function listRoles(req, res, next) {
  try {
    const { search, status, roleType, riskLevel, department, companyId } = req.query;
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin && companyId && !assignedCompanyIds.includes(String(companyId))) {
      return errorResponse(
        res,
        'Cross-company access denied: You cannot list roles for an unassigned company.',
        'FORBIDDEN',
        403
      );
    }

    const andConditions = [];

    if (status && ['active', 'inactive'].includes(status)) {
      andConditions.push({ status });
    }

    if (roleType === 'system') {
      andConditions.push({ isSystem: true });
    } else if (roleType === 'custom') {
      andConditions.push({ isSystem: false });
    }

    if (riskLevel && ['LOW', 'MEDIUM', 'HIGH'].includes(riskLevel.toUpperCase())) {
      andConditions.push({ riskLevel: riskLevel.toUpperCase() });
    }

    if (department && department.trim()) {
      andConditions.push({ department: new RegExp(escapeRegex(department.trim()), 'i') });
    }

    if (search && search.trim()) {
      const reg = new RegExp(escapeRegex(search.trim()), 'i');
      andConditions.push({
        $or: [{ name: reg }, { code: reg }, { key: reg }, { department: reg }, { description: reg }],
      });
    }

    let scopeFilter = {};
    let countCompanyScopeIds = null;

    if (req.isSuperAdmin) {
      if (companyId && mongoose.Types.ObjectId.isValid(companyId)) {
        scopeFilter = { $or: [{ company: companyId }, { company: null }] };
        countCompanyScopeIds = [companyId];
      }
    } else {
      if (assignedCompanyIds.length === 0) {
        return successResponse(res, {
          roles: [],
          availablePermissions: [],
          modules: [],
          stats: { totalRoles: 0, activeRoles: 0, inactiveRoles: 0, totalAssignedUsers: 0 },
        });
      }

      const targetCompanyIds = companyId ? [String(companyId)] : assignedCompanyIds;
      countCompanyScopeIds = targetCompanyIds;
      scopeFilter = {
        key: { $ne: 'super_admin' },
        company: { $in: targetCompanyIds },
      };
    }

    if (Object.keys(scopeFilter).length > 0) {
      andConditions.push(scopeFilter);
    }

    const finalQuery = andConditions.length > 0 ? { $and: andConditions } : {};

    const roles = await Role.find(finalQuery)
      .populate('company', 'name')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .sort({ isSystem: -1, name: 1 });

    // Count assigned users strictly within visible company scope for non-Super Admins
    const roleIds = roles.map((r) => r._id);
    const userMatch = { roles: { $in: roleIds } };

    if (!req.isSuperAdmin) {
      const superAdminRole = await Role.findOne({ key: 'super_admin' }).select('_id').lean();
      if (superAdminRole) {
        userMatch.roles = { $in: roleIds, $ne: superAdminRole._id };
      }
      userMatch.assignedCompanies = {
        $in: (countCompanyScopeIds || []).map((id) => new mongoose.Types.ObjectId(id)),
      };
    }

    const userRoleCounts = await User.aggregate([
      { $match: userMatch },
      { $unwind: '$roles' },
      { $match: { roles: { $in: roleIds } } },
      { $group: { _id: '$roles', count: { $sum: 1 } } },
    ]);

    const countMap = new Map();
    userRoleCounts.forEach((item) => {
      countMap.set(item._id.toString(), item.count);
    });

    const enrichedRoles = roles.map((role) => {
      const doc = role.toObject();
      doc.tier = getRoleTier(role);
      doc.assignedUserCount = countMap.get(role._id.toString()) || 0;
      const risk = computeRoleRiskProfile(doc.permissions || []);
      doc.riskLevel = doc.riskLevel || risk.riskLevel;
      doc.highRiskCount =
        typeof doc.highRiskCount === 'number' && doc.highRiskCount > 0
          ? doc.highRiskCount
          : risk.highRiskCount;
      doc.highRiskPermissions = risk.highRiskPermissions;
      return doc;
    });

    const baseStatsFilter = Object.keys(scopeFilter).length > 0 ? scopeFilter : {};
    const userStatsFilter = { roles: { $exists: true, $not: { $size: 0 } } };
    if (!req.isSuperAdmin) {
      const superAdminRole = await Role.findOne({ key: 'super_admin' }).select('_id').lean();
      if (superAdminRole) {
        userStatsFilter.roles = { $exists: true, $not: { $size: 0 }, $ne: superAdminRole._id };
      }
      userStatsFilter.assignedCompanies = { $in: countCompanyScopeIds || [] };
    }

    const [totalRoles, activeRoles, inactiveRoles, customRoles, totalAssignedUsers] = await Promise.all([
      Role.countDocuments(baseStatsFilter),
      Role.countDocuments({ ...baseStatsFilter, status: 'active' }),
      Role.countDocuments({ ...baseStatsFilter, status: 'inactive' }),
      Role.countDocuments({ ...baseStatsFilter, isSystem: false }),
      User.countDocuments(userStatsFilter),
    ]);

    const highRiskRoles = enrichedRoles.filter((r) => r.riskLevel === 'HIGH' || (r.highRiskCount || 0) > 0).length;

    const ctx = await resolveContextCompanyAndSettings(req, companyId || null);
    const scopedModules = req.isSuperAdmin
      ? getPermissionsRegistryPayload()
      : getPermissionsRegistryPayload({
        isSuperAdmin: false,
        userPermissions: req.userPermissions,
        company: ctx.company,
        systemSettings: ctx.settings,
      });

    const highLevelModules = getHighLevelPermissionsRegistryPayload(
      req.isSuperAdmin
        ? null
        : {
          isSuperAdmin: false,
          userPermissions: req.userPermissions,
          company: ctx.company,
          systemSettings: ctx.settings,
        }
    );

    const treePayload = getModuleTreeRegistryPayload(
      req.isSuperAdmin
        ? null
        : {
          isSuperAdmin: false,
          userPermissions: req.userPermissions,
          company: ctx.company,
          systemSettings: ctx.settings,
        }
    );

    return successResponse(res, {
      roles: enrichedRoles,
      availablePermissions: req.isSuperAdmin
        ? SYSTEM_PERMISSIONS
        : Array.from(new Set(highLevelModules.flatMap((m) => m.allPermissions || []))),
      modules: scopedModules,
      highLevelModules,
      moduleTree: treePayload.moduleTree,
      specialOperations: treePayload.specialOperations,
      stats: {
        totalRoles,
        activeRoles,
        inactiveRoles,
        customRoles,
        highRiskRoles,
        totalAssignedUsers,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve one role by ID with company isolation & populated assigned users
 */
export async function getRole(req, res, next) {
  try {
    const { id } = req.params;
    const role = await Role.findById(id)
      .populate('company', 'name')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin) {
      if (role.key === 'super_admin') {
        return errorResponse(res, 'Access denied: Super Admin role is restricted.', 'FORBIDDEN', 403);
      }
      if (role.company && !assignedCompanyIds.includes(role.company._id.toString())) {
        return errorResponse(
          res,
          'Cross-company access denied: This role belongs to another company.',
          'FORBIDDEN',
          403
        );
      }
      if (!role.company && !role.isSystem) {
        return errorResponse(res, 'Access denied to global custom role.', 'FORBIDDEN', 403);
      }
    }

    const userFilter = { roles: role._id };
    if (!req.isSuperAdmin) {
      const superAdminRole = await Role.findOne({ key: 'super_admin' }).select('_id').lean();
      if (superAdminRole) {
        userFilter.$and = [{ roles: role._id }, { roles: { $ne: superAdminRole._id } }];
        delete userFilter.roles;
      }
      userFilter.assignedCompanies = role.company
        ? role.company._id
        : { $in: assignedCompanyIds };
    }

    const assignedUsers = await User.find(userFilter)
      .select('name email status assignedCompanies lastLoginAt')
      .populate('assignedCompanies', 'name');

    const roleDoc = role.toObject();
    roleDoc.tier = getRoleTier(role);
    roleDoc.assignedUserCount = assignedUsers.length;

    return successResponse(res, {
      role: roleDoc,
      assignedUsers,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Create a new company-scoped custom role with strict ceiling & escalation checks
 */
export async function createRole(req, res, next) {
  try {
    const {
      name,
      code,
      department,
      description,
      template,
      roleTemplate,
      permissions,
      specialPermissions = [],
      dataAccessScope,
      highRiskAcknowledged,
      moduleTreeSelections,
      schemaVersion = 1,
      reason = '',
      status = 'active',
      company,
      companyId,
      assignedUserIds,
    } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Role name is required.', 'VALIDATION_ERROR', 400);
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 100) {
      return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
    }

    const normalizedCode = code && typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (normalizedCode && !/^[A-Z0-9_-]{2,40}$/.test(normalizedCode)) {
      return errorResponse(
        res,
        'Role code must be 2–40 characters containing only uppercase letters, numbers, dashes, or underscores.',
        'VALIDATION_ERROR',
        400
      );
    }

    const settings = await getOrCreateGlobalSettings();
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin && settings?.security?.allowCompanyAdminCreateRoles === false) {
      return errorResponse(
        res,
        'Role creation by Company Administrators is currently disabled in System Settings.',
        'FORBIDDEN',
        403
      );
    }

    if (!req.isSuperAdmin && /^(super|company)[\s_-]*admin$/i.test(trimmedName)) {
      return errorResponse(
        res,
        'Reserved system role name: Custom roles cannot be named Super Admin or Company Admin.',
        'FORBIDDEN',
        403
      );
    }

    // Resolve & enforce target company
    let targetCompanyId = company || companyId || null;
    if (!req.isSuperAdmin) {
      if (!targetCompanyId) {
        targetCompanyId = getRequestedCompanyId(req) || assignedCompanyIds[0] || null;
      }
      if (!targetCompanyId || !assignedCompanyIds.includes(String(targetCompanyId))) {
        return errorResponse(
          res,
          'Cross-company role creation denied: Roles created by a Company Admin must belong to their assigned company.',
          'FORBIDDEN',
          403
        );
      }
    }

    let companyDoc = null;
    if (targetCompanyId) {
      if (!mongoose.Types.ObjectId.isValid(targetCompanyId)) {
        return errorResponse(res, 'Invalid company ID format.', 'VALIDATION_ERROR', 400);
      }
      companyDoc = await Company.findById(targetCompanyId)
        .select('name enabledModules permissionCeilings')
        .lean();
      if (!companyDoc) {
        return errorResponse(res, 'Target company not found.', 'NOT_FOUND', 404);
      }
      targetCompanyId = companyDoc._id.toString();
    }

    // Check maxCustomRolesPerCompany policy for non-Super Admins
    if (!req.isSuperAdmin && targetCompanyId) {
      const maxRoles = settings?.security?.maxCustomRolesPerCompany || 50;
      const existingCount = await Role.countDocuments({ company: targetCompanyId, isSystem: false });
      if (existingCount >= maxRoles) {
        return errorResponse(
          res,
          `Custom role limit (${maxRoles}) reached for this company.`,
          'LIMIT_EXCEEDED',
          400
        );
      }
    }

    // Validate duplicate name strictly within target company scope (two companies CAN share same role name)
    const existingName = await Role.findOne({
      name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i'),
      company: targetCompanyId || null,
    });
    if (existingName) {
      return errorResponse(
        res,
        `A role with the name "${trimmedName}" already exists in this company scope.`,
        'DUPLICATE_RECORD',
        409
      );
    }

    if (normalizedCode) {
      const existingCode = await Role.findOne({
        code: normalizedCode,
        company: targetCompanyId || null,
      });
      if (existingCode) {
        return errorResponse(
          res,
          `A role with the code "${normalizedCode}" already exists in this company scope.`,
          'DUPLICATE_RECORD',
          409
        );
      }
    }

    const scopeCheck = await normalizeAndValidateDataScope(dataAccessScope, targetCompanyId, req);
    if (!scopeCheck.valid) {
      return errorResponse(res, scopeCheck.message, scopeCheck.code, scopeCheck.status);
    }

    // Generate unique company-prefixed key so identical role names across Company A & B never collide
    let baseSlug = slugifyRoleName(trimmedName) || 'role';
    if (!req.isSuperAdmin && baseSlug === 'super_admin') {
      baseSlug = 'custom_role';
    }
    const baseKey = targetCompanyId
      ? `c_${targetCompanyId.slice(-6)}_${baseSlug}`
      : baseSlug;
    let uniqueKey = baseKey;
    let counter = 1;
    while (await Role.findOne({ key: uniqueKey })) {
      uniqueKey = `${baseKey}_${counter++}`;
    }

    // Resolve and validate permissions (supports moduleAssignments array OR granular permissions array)
    let resolvedIncomingPermissions = permissions;
    if (Array.isArray(req.body.moduleAssignments) && req.body.moduleAssignments.length > 0 && (!Array.isArray(permissions) || permissions.length === 0)) {
      resolvedIncomingPermissions = resolveModuleAssignmentsToPermissions(
        req.body.moduleAssignments,
        req.isSuperAdmin
          ? null
          : {
            isSuperAdmin: false,
            userPermissions: req.userPermissions,
            company: companyDoc,
            systemSettings: settings,
          }
      );
    }

    let candidatePermissions;
    if (Array.isArray(resolvedIncomingPermissions) && resolvedIncomingPermissions.length > 0) {
      const check = validateAndFilterPermissionsForActor({
        permissions: resolvedIncomingPermissions,
        isSuperAdmin: req.isSuperAdmin,
        userPermissions: req.userPermissions,
        company: companyDoc,
        systemSettings: settings,
      });
      if (!check.valid) {
        return errorResponse(
          res,
          check.message,
          check.code || 'FORBIDDEN',
          check.code === 'VALIDATION_ERROR' ? 400 : 403
        );
      }
      candidatePermissions = check.cleaned;
    } else {
      return errorResponse(res, 'At least one permission must be selected.', 'VALIDATION_ERROR', 400);
    }

    // Validate initial assigned users belong to company and are not super_admin
    if (Array.isArray(assignedUserIds) && assignedUserIds.length > 0) {
      const targetUsers = await User.find({ _id: { $in: assignedUserIds } }).populate('roles', 'key');
      for (const u of targetUsers) {
        if (!req.isSuperAdmin && isUserDocSuperAdmin(u)) {
          return errorResponse(res, 'Cannot assign Super Admin accounts to custom roles.', 'FORBIDDEN', 403);
        }
        if (targetCompanyId) {
          const uCompanies = resolveAssignedCompanyIds(u);
          if (!uCompanies.includes(targetCompanyId)) {
            return errorResponse(
              res,
              'Cross-company assignment denied: All assigned users must belong to the role company.',
              'FORBIDDEN',
              403
            );
          }
        }
      }
    }

    const combinedRequestedPermissions = Array.isArray(candidatePermissions)
      ? Array.from(
        new Set([
          ...candidatePermissions,
          ...(Array.isArray(specialPermissions) ? specialPermissions : []),
        ])
      )
      : candidatePermissions;

    // Validate specialPermissions if supplied alongside permissions
    let finalPermissions = combinedRequestedPermissions;
    if (Array.isArray(specialPermissions) && specialPermissions.length > 0) {
      const spCheck = validateAndFilterPermissionsForActor({
        permissions: finalPermissions,
        isSuperAdmin: req.isSuperAdmin,
        userPermissions: req.userPermissions,
        company: companyDoc,
        systemSettings: settings,
      });
      if (!spCheck.valid) {
        return errorResponse(
          res,
          spCheck.message,
          spCheck.code || 'FORBIDDEN',
          spCheck.code === 'VALIDATION_ERROR' ? 400 : 403
        );
      }
      finalPermissions = spCheck.cleaned;
    }

    const riskProfile = computeRoleRiskProfile(finalPermissions);
    if (Number(schemaVersion) >= 2 && riskProfile.highRiskCount > 0 && highRiskAcknowledged === false) {
      return errorResponse(
        res,
        'High-risk permissions require explicit risk acknowledgment before saving.',
        'VALIDATION_ERROR',
        400
      );
    }

    const role = new Role({
      name: trimmedName,
      key: uniqueKey,
      code: normalizedCode,
      department: department ? String(department).trim() : '',
      description: description ? description.trim() : '',
      status: ['active', 'inactive'].includes(status) ? status : 'active',
      permissions: finalPermissions,
      specialPermissions: Array.isArray(specialPermissions)
        ? specialPermissions.filter((p) => finalPermissions.includes(p))
        : riskProfile.highRiskPermissions,
      dataAccessScope: scopeCheck.value,
      riskLevel: riskProfile.riskLevel,
      highRiskCount: riskProfile.highRiskCount,
      highRiskAcknowledged: Boolean(highRiskAcknowledged || riskProfile.highRiskCount === 0),
      moduleTreeSelections: moduleTreeSelections || null,
      schemaVersion: Number(schemaVersion) >= 2 ? 2 : 1,
      isSystem: false,
      company: targetCompanyId || null,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    let assignedCount = 0;
    await runWithTransactionIfSupported(async (session) => {
      const opts = session ? { session } : undefined;
      await role.save(opts);

      if (Array.isArray(assignedUserIds) && assignedUserIds.length > 0) {
        const updateResult = await User.updateMany(
          { _id: { $in: assignedUserIds } },
          { $addToSet: { roles: role._id } },
          opts
        );
        assignedCount = updateResult.modifiedCount || 0;
      }

      await AuditLog.create(
        [
          {
            action: 'ROLE_CREATED',
            targetType: 'Role',
            targetId: role._id,
            targetName: role.name,
            company: role.company,
            performedBy: req.user._id,
            oldValues: null,
            newValues: {
              name: role.name,
              code: role.code,
              department: role.department,
              status: role.status,
              dataAccessScope: role.dataAccessScope,
              riskLevel: role.riskLevel,
              permissions: role.permissions,
            },
            reason: String(reason || '').trim(),
            ipAddress: getClientIp(req),
            details: {
              key: role.key,
              code: role.code,
              status: role.status,
              riskLevel: role.riskLevel,
              permissionsCount: role.permissions.length,
              initialAssignedUsers: assignedCount,
            },
          },
        ],
        session ? { session, ordered: true } : undefined
      );
    });

    await role.populate('company', 'name');
    const roleDoc = role.toObject();
    roleDoc.tier = getRoleTier(role);
    roleDoc.assignedUserCount = assignedCount;

    return successResponse(res, { role: roleDoc }, 201);
  } catch (err) {
    next(err);
  }
}

/**
 * Update an existing role with strict company isolation, system-role lock, and escalation checks
 */
export async function updateRole(req, res, next) {
  try {
    const { id } = req.params;
    const {
      name,
      code,
      department,
      description,
      permissions,
      specialPermissions,
      dataAccessScope,
      highRiskAcknowledged,
      moduleTreeSelections,
      schemaVersion,
      reason = '',
      status,
      assignedUserIds,
    } = req.body;

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const oldSnapshot = {
      name: role.name,
      code: role.code || '',
      department: role.department || '',
      description: role.description || '',
      status: role.status,
      dataAccessScope: role.dataAccessScope,
      riskLevel: role.riskLevel || 'LOW',
      permissions: [...(role.permissions || [])],
    };

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin) {
      if (role.key === 'super_admin' || role.isSystem || !role.company) {
        return errorResponse(
          res,
          'Only a Super Admin can modify system or global roles. Duplicate the role to customize it for your company.',
          'FORBIDDEN',
          403
        );
      }
      if (!assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(
          res,
          'Cross-company role modification denied: This role belongs to another company.',
          'FORBIDDEN',
          403
        );
      }
    }

    if (role.isSystem) {
      if (status === 'inactive') {
        return errorResponse(res, 'System roles cannot be deactivated.', 'FORBIDDEN', 403);
      }
      if (name && name.trim() !== role.name) {
        return errorResponse(res, 'System role names cannot be modified.', 'FORBIDDEN', 403);
      }
    }

    if (name && name.trim()) {
      const trimmedName = name.trim();
      if (trimmedName.length > 100) {
        return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
      }
      if (!req.isSuperAdmin && /^super[\s_-]*admin$/i.test(trimmedName)) {
        return errorResponse(res, 'Reserved role name cannot be used.', 'FORBIDDEN', 403);
      }

      if (trimmedName.toLowerCase() !== role.name.toLowerCase()) {
        const existingName = await Role.findOne({
          _id: { $ne: role._id },
          name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i'),
          company: role.company || null,
        });
        if (existingName) {
          return errorResponse(
            res,
            `A role with the name "${trimmedName}" already exists in this company scope.`,
            'DUPLICATE_RECORD',
            409
          );
        }
        role.name = trimmedName;
      }
    }

    if (code !== undefined) {
      const normalizedCode = code && typeof code === 'string' ? code.trim().toUpperCase() : '';
      if (normalizedCode && !/^[A-Z0-9_-]{2,40}$/.test(normalizedCode)) {
        return errorResponse(
          res,
          'Role code must be 2–40 characters containing only uppercase letters, numbers, dashes, or underscores.',
          'VALIDATION_ERROR',
          400
        );
      }
      if (normalizedCode && normalizedCode !== (role.code || '')) {
        const existingCode = await Role.findOne({
          _id: { $ne: role._id },
          code: normalizedCode,
          company: role.company || null,
        });
        if (existingCode) {
          return errorResponse(
            res,
            `A role with the code "${normalizedCode}" already exists in this company scope.`,
            'DUPLICATE_RECORD',
            409
          );
        }
      }
      role.code = normalizedCode;
    }

    if (department !== undefined) {
      role.department = department ? String(department).trim() : '';
    }

    if (description !== undefined) {
      role.description = description ? description.trim() : '';
    }

    if (status && ['active', 'inactive'].includes(status)) {
      if (role.isSystem && status === 'inactive') {
        return errorResponse(res, 'System roles cannot be deactivated.', 'FORBIDDEN', 403);
      }
      role.status = status;
    }

    if (dataAccessScope !== undefined) {
      const scopeCheck = await normalizeAndValidateDataScope(
        dataAccessScope,
        role.company ? role.company.toString() : null,
        req
      );
      if (!scopeCheck.valid) {
        return errorResponse(res, scopeCheck.message, scopeCheck.code, scopeCheck.status);
      }
      role.dataAccessScope = scopeCheck.value;
    }

    const settings = await getOrCreateGlobalSettings();
    const companyDoc = role.company
      ? await Company.findById(role.company).select('name enabledModules permissionCeilings').lean()
      : null;

    let resolvedUpdatedPermissions = permissions;
    if (Array.isArray(req.body.moduleAssignments) && (permissions === undefined || !Array.isArray(permissions))) {
      resolvedUpdatedPermissions = resolveModuleAssignmentsToPermissions(
        req.body.moduleAssignments,
        req.isSuperAdmin
          ? null
          : {
            isSuperAdmin: false,
            userPermissions: req.userPermissions,
            company: companyDoc,
            systemSettings: settings,
          }
      );
    }

    if (resolvedUpdatedPermissions !== undefined && Array.isArray(resolvedUpdatedPermissions)) {
      const mergedUpdated = Array.from(
        new Set([
          ...resolvedUpdatedPermissions,
          ...(Array.isArray(specialPermissions) ? specialPermissions : []),
        ])
      );
      const check = validateAndFilterPermissionsForActor({
        permissions: mergedUpdated,
        isSuperAdmin: req.isSuperAdmin,
        userPermissions: req.userPermissions,
        company: companyDoc,
        systemSettings: settings,
      });
      if (!check.valid) {
        return errorResponse(
          res,
          check.message,
          check.code || 'FORBIDDEN',
          check.code === 'VALIDATION_ERROR' ? 400 : 403
        );
      }
      role.permissions = check.cleaned;
    } else if (req.body.applyTemplate && (req.body.template || req.body.roleTemplate)) {
      const chosenTemplate = req.body.template || req.body.roleTemplate;
      const templatePerms = clipPermissionsForContext({
        permissions: getTemplatePermissions(chosenTemplate),
        isSuperAdmin: req.isSuperAdmin,
        userPermissions: req.userPermissions,
        company: companyDoc,
        systemSettings: settings,
      });
      role.permissions = templatePerms;
    }

    const updatedRisk = computeRoleRiskProfile(role.permissions || []);
    if (Number(schemaVersion) >= 2 && updatedRisk.highRiskCount > 0 && highRiskAcknowledged === false) {
      return errorResponse(
        res,
        'High-risk permissions require explicit risk acknowledgment before saving.',
        'VALIDATION_ERROR',
        400
      );
    }

    role.riskLevel = updatedRisk.riskLevel;
    role.highRiskCount = updatedRisk.highRiskCount;
    if (specialPermissions !== undefined) {
      role.specialPermissions = Array.isArray(specialPermissions)
        ? specialPermissions.filter((p) => (role.permissions || []).includes(p))
        : updatedRisk.highRiskPermissions;
    } else {
      role.specialPermissions = updatedRisk.highRiskPermissions;
    }
    if (highRiskAcknowledged !== undefined) {
      role.highRiskAcknowledged = Boolean(highRiskAcknowledged);
    }
    if (moduleTreeSelections !== undefined) {
      role.moduleTreeSelections = moduleTreeSelections;
    }
    if (schemaVersion !== undefined) {
      role.schemaVersion = Number(schemaVersion) >= 2 ? 2 : 1;
    }

    role.updatedBy = req.user._id;

    if (Array.isArray(assignedUserIds)) {
      if (role.key === 'super_admin') {
        const activeUsersCount = await User.countDocuments({
          _id: { $in: assignedUserIds },
          status: 'active',
        });
        if (activeUsersCount === 0) {
          return errorResponse(res, 'Cannot remove all active users from Super Admin role.', 'LAST_SUPER_ADMIN', 400);
        }
      }

      if (!req.isSuperAdmin || role.company) {
        const targetUsers = await User.find({ _id: { $in: assignedUserIds } }).populate('roles', 'key');
        for (const u of targetUsers) {
          if (!req.isSuperAdmin && isUserDocSuperAdmin(u)) {
            return errorResponse(res, 'Cannot assign Super Admin accounts via custom role.', 'FORBIDDEN', 403);
          }
          if (role.company && !resolveAssignedCompanyIds(u).includes(role.company.toString())) {
            return errorResponse(
              res,
              'Cross-company assignment denied: Users must belong to the role company.',
              'FORBIDDEN',
              403
            );
          }
        }
      }
    }

    const oldPermsSet = new Set(oldSnapshot.permissions || []);
    const newPermsSet = new Set(role.permissions || []);
    const addedPermissions = (role.permissions || []).filter((p) => !oldPermsSet.has(p));
    const removedPermissions = (oldSnapshot.permissions || []).filter((p) => !newPermsSet.has(p));
    const permissionsOrScopeChanged =
      addedPermissions.length > 0 ||
      removedPermissions.length > 0 ||
      role.status !== oldSnapshot.status ||
      JSON.stringify(role.dataAccessScope) !== JSON.stringify(oldSnapshot.dataAccessScope);

    if (permissionsOrScopeChanged) {
      role.permissionsVersion = Number(role.permissionsVersion || 0) + 1;
    }

    await runWithTransactionIfSupported(async (session) => {
      const opts = session ? { session } : undefined;
      await role.save(opts);

      if (permissionsOrScopeChanged) {
        await User.updateMany(
          { roles: role._id },
          { $inc: { tokenVersion: 1 } },
          opts
        );
      }

      if (Array.isArray(assignedUserIds)) {
        await User.updateMany(
          { _id: { $in: assignedUserIds } },
          { $addToSet: { roles: role._id }, $inc: { tokenVersion: 1 } },
          opts
        );

        const pullFilter = { roles: role._id, _id: { $nin: assignedUserIds } };
        if (!req.isSuperAdmin && role.company) {
          pullFilter.assignedCompanies = role.company;
        }
        await User.updateMany(pullFilter, { $pull: { roles: role._id }, $inc: { tokenVersion: 1 } }, opts);
      }

      const auditEntries = [
        {
          action: 'ROLE_UPDATED',
          targetType: 'Role',
          targetId: role._id,
          targetName: role.name,
          company: role.company,
          performedBy: req.user._id,
          oldValues: oldSnapshot,
          newValues: {
            name: role.name,
            code: role.code || '',
            department: role.department || '',
            description: role.description || '',
            status: role.status,
            dataAccessScope: role.dataAccessScope,
            riskLevel: role.riskLevel,
            permissions: role.permissions,
          },
          reason: String(reason || '').trim(),
          ipAddress: getClientIp(req),
          details: {
            status: role.status,
            permissionsCount: role.permissions.length,
            addedCount: addedPermissions.length,
            removedCount: removedPermissions.length,
          },
        },
      ];

      if (addedPermissions.length > 0) {
        auditEntries.push({
          action: 'PERMISSION_GRANTED',
          targetType: 'Role',
          targetId: role._id,
          targetName: role.name,
          company: role.company,
          performedBy: req.user._id,
          oldValues: { permissions: oldSnapshot.permissions },
          newValues: { addedPermissions },
          reason: String(reason || '').trim(),
          ipAddress: getClientIp(req),
          details: { permissions: addedPermissions },
        });
      }

      if (removedPermissions.length > 0) {
        auditEntries.push({
          action: 'PERMISSION_REVOKED',
          targetType: 'Role',
          targetId: role._id,
          targetName: role.name,
          company: role.company,
          performedBy: req.user._id,
          oldValues: { revokedPermissions: removedPermissions },
          newValues: { permissions: role.permissions },
          reason: String(reason || '').trim(),
          ipAddress: getClientIp(req),
          details: { permissions: removedPermissions },
        });
      }

      await AuditLog.create(auditEntries, session ? { session, ordered: true } : undefined);
    });

    const assignedCount = await User.countDocuments({ roles: role._id });

    await role.populate('company', 'name');
    const roleDoc = role.toObject();
    roleDoc.tier = getRoleTier(role);
    roleDoc.assignedUserCount = assignedCount;

    return successResponse(res, { role: roleDoc });
  } catch (err) {
    next(err);
  }
}

/**
 * Duplicate an existing role into a company-scoped custom role
 */
export async function duplicateRole(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description, company, companyId } = req.body;

    const sourceRole = await Role.findById(id);
    if (!sourceRole) {
      return errorResponse(res, 'Source role not found.', 'NOT_FOUND', 404);
    }

    const settings = await getOrCreateGlobalSettings();
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin) {
      if (settings?.security?.allowCompanyAdminCloneRoles === false) {
        return errorResponse(
          res,
          'Role cloning by Company Administrators is disabled in System Settings.',
          'FORBIDDEN',
          403
        );
      }
      if (sourceRole.key === 'super_admin') {
        return errorResponse(res, 'Cannot duplicate the Super Admin role.', 'FORBIDDEN', 403);
      }
      if (sourceRole.company && !assignedCompanyIds.includes(sourceRole.company.toString())) {
        return errorResponse(res, 'Cross-company role duplication denied.', 'FORBIDDEN', 403);
      }
    }

    let targetCompanyId = company || companyId || (sourceRole.company ? sourceRole.company.toString() : null);
    if (!req.isSuperAdmin) {
      if (!targetCompanyId) {
        targetCompanyId = getRequestedCompanyId(req) || assignedCompanyIds[0] || null;
      }
      if (!targetCompanyId || !assignedCompanyIds.includes(String(targetCompanyId))) {
        return errorResponse(res, 'Duplicated role must belong to your assigned company.', 'FORBIDDEN', 403);
      }
    }

    const newName = (name && name.trim()) || `Copy of ${sourceRole.name}`;
    if (newName.length > 100) {
      return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
    }

    const existing = await Role.findOne({
      name: new RegExp(`^${escapeRegex(newName)}$`, 'i'),
      company: targetCompanyId || null,
    });
    if (existing) {
      return errorResponse(
        res,
        `A role with the name "${newName}" already exists in this company scope.`,
        'DUPLICATE_RECORD',
        409
      );
    }

    let baseSlug = slugifyRoleName(newName) || 'role_copy';
    if (!req.isSuperAdmin && baseSlug === 'super_admin') baseSlug = 'custom_role_copy';
    const baseKey = targetCompanyId
      ? `c_${String(targetCompanyId).slice(-6)}_${baseSlug}`
      : baseSlug;
    let uniqueKey = baseKey;
    let counter = 1;
    while (await Role.findOne({ key: uniqueKey })) {
      uniqueKey = `${baseKey}_${counter++}`;
    }

    const companyDoc = targetCompanyId
      ? await Company.findById(targetCompanyId).select('name enabledModules permissionCeilings').lean()
      : null;

    const allowedPermissions = clipPermissionsForContext({
      permissions: sourceRole.permissions || [],
      isSuperAdmin: req.isSuperAdmin,
      userPermissions: req.userPermissions,
      company: companyDoc,
      systemSettings: settings,
    });

    const cloneRisk = computeRoleRiskProfile(allowedPermissions);
    const clonedCode = req.body.code && typeof req.body.code === 'string'
      ? req.body.code.trim().toUpperCase()
      : '';

    const newRole = new Role({
      name: newName,
      key: uniqueKey,
      code: clonedCode,
      department: req.body.department !== undefined ? String(req.body.department).trim() : (sourceRole.department || ''),
      description:
        description !== undefined
          ? description.trim()
          : sourceRole.description
            ? `Cloned from ${sourceRole.name}. ${sourceRole.description}`
            : `Cloned from ${sourceRole.name}.`,
      status: 'active',
      permissions: allowedPermissions,
      specialPermissions: cloneRisk.highRiskPermissions,
      dataAccessScope: sourceRole.dataAccessScope || { type: 'own_branch', branchIds: [] },
      riskLevel: cloneRisk.riskLevel,
      highRiskCount: cloneRisk.highRiskCount,
      highRiskAcknowledged: Boolean(req.body.highRiskAcknowledged ?? sourceRole.highRiskAcknowledged),
      moduleTreeSelections: sourceRole.moduleTreeSelections || null,
      schemaVersion: sourceRole.schemaVersion || 1,
      isSystem: false,
      company: targetCompanyId || null,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await newRole.save();

    await AuditLog.create({
      action: 'ROLE_DUPLICATED',
      targetType: 'Role',
      targetId: newRole._id,
      targetName: newRole.name,
      company: newRole.company,
      performedBy: req.user._id,
      oldValues: { sourceRoleId: sourceRole._id, sourceRoleName: sourceRole.name },
      newValues: {
        name: newRole.name,
        code: newRole.code,
        permissionsCount: allowedPermissions.length,
        riskLevel: newRole.riskLevel,
      },
      reason: String(req.body.reason || '').trim(),
      ipAddress: getClientIp(req),
      details: {
        sourceRoleId: sourceRole._id,
        sourceRoleName: sourceRole.name,
      },
    });

    await newRole.populate('company', 'name');
    const roleDoc = newRole.toObject();
    roleDoc.tier = getRoleTier(newRole);
    roleDoc.assignedUserCount = 0;

    return successResponse(res, { role: roleDoc }, 201);
  } catch (err) {
    next(err);
  }
}

/**
 * Toggle status of a custom role (Active / Inactive)
 */
export async function updateRoleStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive'].includes(status)) {
      return errorResponse(res, 'Status must be either active or inactive.', 'VALIDATION_ERROR', 400);
    }

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    if (!req.isSuperAdmin) {
      if (role.isSystem || !role.company) {
        return errorResponse(res, 'Only a Super Admin can change system role status.', 'FORBIDDEN', 403);
      }
      if (!assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(res, 'Cross-company role modification denied.', 'FORBIDDEN', 403);
      }
    }

    if (role.isSystem && status === 'inactive') {
      return errorResponse(res, 'System roles cannot be deactivated.', 'FORBIDDEN', 403);
    }

    const prevStatus = role.status;
    role.status = status;
    role.permissionsVersion = Number(role.permissionsVersion || 0) + 1;
    role.updatedBy = req.user._id;
    await role.save();

    if (prevStatus !== status) {
      await User.updateMany({ roles: role._id }, { $inc: { tokenVersion: 1 } });
    }

    const assignedUserCount = await User.countDocuments({ roles: role._id });

    await AuditLog.create({
      action: status === 'inactive' ? 'ROLE_DEACTIVATED' : 'ROLE_STATUS_CHANGED',
      targetType: 'Role',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      oldValues: { status: prevStatus },
      newValues: { status },
      reason: String(req.body.reason || '').trim(),
      ipAddress: getClientIp(req),
      details: { status, prevStatus, assignedUserCount },
    });

    await role.populate('company', 'name');
    const roleDoc = role.toObject();
    roleDoc.tier = getRoleTier(role);
    roleDoc.assignedUserCount = assignedUserCount;

    return successResponse(res, {
      role: roleDoc,
      message: `Role "${role.name}" has been ${status === 'active' ? 'activated' : 'deactivated'}.`,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Delete a custom role with company isolation and assignment checks
 */
export async function deleteRole(req, res, next) {
  try {
    const { id } = req.params;
    const { force, unassign } = req.query;
    const reassignToRoleId = req.body?.reassignToRoleId || req.query?.reassignToRoleId || null;

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    if (role.isSystem) {
      return errorResponse(res, `Fixed system role "${role.name}" cannot be deleted.`, 'FORBIDDEN', 403);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    if (!req.isSuperAdmin) {
      if (role.isSystem || !role.company) {
        return errorResponse(res, 'System roles cannot be deleted by Company Admin.', 'FORBIDDEN', 403);
      }
      if (!assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(res, 'Cross-company role deletion denied.', 'FORBIDDEN', 403);
      }
    }

    const assignedUsers = await User.find({ roles: role._id }).select('name email assignedCompanies');
    const isForced = force === 'true' || force === true || unassign === 'true' || unassign === true;

    let replacementRole = null;
    if (reassignToRoleId) {
      if (!mongoose.Types.ObjectId.isValid(reassignToRoleId)) {
        return errorResponse(res, 'Invalid replacement role ID format.', 'VALIDATION_ERROR', 400);
      }
      if (reassignToRoleId.toString() === role._id.toString()) {
        return errorResponse(res, 'Replacement role must be different from the role being deleted.', 'VALIDATION_ERROR', 400);
      }
      replacementRole = await Role.findById(reassignToRoleId);
      if (!replacementRole || replacementRole.status !== 'active') {
        return errorResponse(res, 'Replacement role does not exist or is inactive.', 'VALIDATION_ERROR', 400);
      }
      if (replacementRole.key === 'super_admin') {
        return errorResponse(res, 'Cannot reassign company users to the Super Admin role.', 'FORBIDDEN', 403);
      }
      if (role.company && replacementRole.company?.toString() !== role.company.toString()) {
        return errorResponse(
          res,
          'Cross-company reassignment denied: Replacement role must belong to the same company.',
          'FORBIDDEN',
          403
        );
      }
    }

    if (assignedUsers.length > 0 && !replacementRole && !isForced) {
      const userNames = assignedUsers.map((u) => u.name || u.email).slice(0, 5).join(', ');
      const extra = assignedUsers.length > 5 ? ` and ${assignedUsers.length - 5} more` : '';
      return errorResponse(
        res,
        `Cannot delete role "${role.name}" because it is currently assigned to ${assignedUsers.length} user(s) (${userNames}${extra}). Please select a replacement role to safely reassign these users before deletion.`,
        'PROTECTED_REFERENCE',
        400,
        {
          assignedCount: assignedUsers.length,
          assignedUsers: assignedUsers.map((u) => ({ id: u._id, name: u.name, email: u.email })),
          requiresReassignment: true,
        }
      );
    }

    if (assignedUsers.length > 0 && replacementRole) {
      const affectedIds = assignedUsers.map((u) => u._id);
      await User.updateMany(
        { _id: { $in: affectedIds } },
        { $addToSet: { roles: replacementRole._id }, $inc: { tokenVersion: 1 } }
      );
      await User.updateMany(
        { _id: { $in: affectedIds } },
        { $pull: { roles: role._id } }
      );
    } else if (assignedUsers.length > 0) {
      await User.updateMany(
        { roles: role._id },
        { $pull: { roles: role._id }, $inc: { tokenVersion: 1 } }
      );
    }

    await Role.findByIdAndDelete(role._id);

    if (replacementRole && assignedUsers.length > 0) {
      await AuditLog.create({
        action: 'ROLE_USERS_ASSIGNED',
        targetType: 'Role',
        targetId: replacementRole._id,
        targetName: replacementRole.name,
        company: replacementRole.company || role.company,
        performedBy: req.user._id,
        reason: `Safe reassignment before deleting role "${role.name}"`,
        ipAddress: getClientIp(req),
        details: {
          fromRoleId: role._id,
          fromRoleName: role.name,
          reassignedUsersCount: assignedUsers.length,
        },
      });
    }

    await AuditLog.create({
      action: 'ROLE_DELETED',
      targetType: 'Role',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      details: {
        key: role.key,
        reassignedUsersCount: replacementRole ? assignedUsers.length : 0,
        reassignedToRoleId: replacementRole?._id || null,
        reassignedToRoleName: replacementRole?.name || null,
        unassignedUsersCount: replacementRole ? 0 : assignedUsers.length,
      },
    });

    const summaryMsg = replacementRole && assignedUsers.length > 0
      ? ` and safely reassigned ${assignedUsers.length} user(s) to "${replacementRole.name}"`
      : assignedUsers.length > 0
        ? ` and unassigned from ${assignedUsers.length} user account(s)`
        : '';

    return successResponse(res, {
      message: `Role "${role.name}" has been permanently deleted${summaryMsg}.`,
      roleId: role._id,
      reassignedCount: replacementRole ? assignedUsers.length : 0,
      unassignedCount: replacementRole ? 0 : assignedUsers.length,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve users assigned to a role (company-isolated)
 */
export async function getRoleUsers(req, res, next) {
  try {
    const { id } = req.params;
    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    if (!req.isSuperAdmin) {
      if (role.key === 'super_admin') {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
      if (role.company && !assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(res, 'Cross-company role access denied.', 'FORBIDDEN', 403);
      }
    }

    const userQuery = { roles: role._id };
    if (!req.isSuperAdmin) {
      const superAdminRole = await Role.findOne({ key: 'super_admin' }).select('_id').lean();
      if (superAdminRole) {
        userQuery.$and = [{ roles: role._id }, { roles: { $ne: superAdminRole._id } }];
        delete userQuery.roles;
      }
      userQuery.assignedCompanies = role.company ? role.company : { $in: assignedCompanyIds };
    }

    const users = await User.find(userQuery)
      .select('name email status assignedCompanies lastLoginAt')
      .populate('assignedCompanies', 'name');

    return successResponse(res, { users, total: users.length });
  } catch (err) {
    next(err);
  }
}

/**
 * Assign / update users for a role (company-isolated)
 */
export async function assignUsersToRole(req, res, next) {
  try {
    const { id } = req.params;
    const { userIds } = req.body;

    if (!Array.isArray(userIds)) {
      return errorResponse(res, 'userIds array is required.', 'VALIDATION_ERROR', 400);
    }

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    if (role.key === 'super_admin' && !req.isSuperAdmin) {
      return errorResponse(res, 'Only a Super Admin can assign the Super Admin role.', 'FORBIDDEN', 403);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    if (!req.isSuperAdmin) {
      if (role.company && !assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(res, 'Cross-company role assignment denied.', 'FORBIDDEN', 403);
      }
    }

    if (role.key === 'super_admin') {
      const activeUsersCount = await User.countDocuments({
        _id: { $in: userIds },
        status: 'active',
      });
      if (activeUsersCount === 0) {
        return errorResponse(res, 'Cannot remove the last active Super Admin.', 'LAST_SUPER_ADMIN', 400);
      }
    }

    // Validate selected users belong within company scope & are not super_admin
    const targetUsers = await User.find({ _id: { $in: userIds } }).populate('roles', 'key');
    for (const u of targetUsers) {
      if (!req.isSuperAdmin && isUserDocSuperAdmin(u)) {
        return errorResponse(res, 'Cannot assign Super Admin accounts to other roles without Super Admin privileges.', 'FORBIDDEN', 403);
      }
      const uCompanies = resolveAssignedCompanyIds(u);
      if (role.company && !uCompanies.includes(role.company.toString())) {
        return errorResponse(
          res,
          'Cross-company assignment denied: Users must belong to the role company.',
          'FORBIDDEN',
          403
        );
      }
      if (!req.isSuperAdmin && !uCompanies.some((c) => assignedCompanyIds.includes(c))) {
        return errorResponse(res, 'Cross-company user assignment denied.', 'FORBIDDEN', 403);
      }
    }

    await User.updateMany(
      { _id: { $in: userIds } },
      { $addToSet: { roles: role._id }, $inc: { tokenVersion: 1 } }
    );

    const pullFilter = { roles: role._id, _id: { $nin: userIds } };
    if (!req.isSuperAdmin) {
      pullFilter.assignedCompanies = role.company ? role.company : { $in: assignedCompanyIds };
    }
    await User.updateMany(pullFilter, { $pull: { roles: role._id }, $inc: { tokenVersion: 1 } });

    const countFilter = { roles: role._id };
    if (!req.isSuperAdmin) {
      countFilter.assignedCompanies = role.company ? role.company : { $in: assignedCompanyIds };
    }
    const assignedCount = await User.countDocuments(countFilter);

    await AuditLog.create({
      action: 'ROLE_USERS_ASSIGNED',
      targetType: 'Role',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      newValues: { userIds, newAssignedCount: assignedCount },
      reason: String(req.body.reason || '').trim(),
      ipAddress: getClientIp(req),
      details: { newAssignedCount: assignedCount },
    });

    return successResponse(res, {
      message: `Updated assigned users for role "${role.name}".`,
      assignedCount,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve immutable permission & assignment audit history for a specific role
 */
export async function getRoleHistory(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid role ID.', 'VALIDATION_ERROR', 400);
    }

    const role = await Role.findById(id).select('name company isSystem key').lean();
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    if (!req.isSuperAdmin) {
      if (role.key === 'super_admin') {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
      if (role.company && !assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(res, 'Cross-company role audit history access denied.', 'FORBIDDEN', 403);
      }
    }

    const query = { targetId: role._id };
    if (!req.isSuperAdmin) {
      query.company = { $in: assignedCompanyIds };
    }

    const logs = await AuditLog.find(query)
      .populate('performedBy', 'name email')
      .populate('company', 'name')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return successResponse(res, { history: logs, role });
  } catch (err) {
    next(err);
  }
}

/**
 * List RBAC Audit Trail events (strictly company-isolated for Company Admins)
 */
export async function listAuditLogs(req, res, next) {
  try {
    const { companyId, action, targetType, search, page = 1, limit = 50 } = req.query;
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    const query = {};
    const andConditions = [];

    const rbacActions = [
      'ROLE_CREATED',
      'ROLE_UPDATED',
      'ROLE_EDITED',
      'ROLE_DUPLICATED',
      'ROLE_CLONED',
      'ROLE_STATUS_CHANGED',
      'ROLE_ACTIVATED',
      'ROLE_DEACTIVATED',
      'ROLE_DELETED',
      'PERMISSION_GRANTED',
      'PERMISSION_REVOKED',
      'ROLE_USERS_ASSIGNED',
      'ROLE_USERS_REMOVED',
      'USER_ROLE_ASSIGNED',
      'USER_ROLE_REMOVED',
      'BRANCH_ACCESS_CHANGED',
      'COMPANY_CEILING_CHANGED',
      'COMPANY_MODULE_POLICY_UPDATED',
      'USER_CREATED',
      'USER_UPDATED',
      'USER_STATUS_CHANGED',
    ];

    if (action && rbacActions.includes(action)) {
      andConditions.push({ action });
    } else {
      andConditions.push({ action: { $in: rbacActions } });
    }

    if (targetType) {
      andConditions.push({ targetType });
    }

    if (search && search.trim()) {
      const reg = new RegExp(escapeRegex(search.trim()), 'i');
      andConditions.push({ $or: [{ targetName: reg }, { reason: reg }, { action: reg }] });
    }

    if (req.isSuperAdmin) {
      if (companyId && companyId !== 'all' && mongoose.Types.ObjectId.isValid(companyId)) {
        andConditions.push({ company: companyId });
      }
    } else {
      if (companyId && companyId !== 'all' && !assignedCompanyIds.includes(String(companyId))) {
        return errorResponse(res, 'Cross-company audit log access denied.', 'FORBIDDEN', 403);
      }
      const targetCompanyIds =
        companyId && companyId !== 'all' ? [String(companyId)] : assignedCompanyIds;
      andConditions.push({ company: { $in: targetCompanyIds } });
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [logs, total] = await Promise.all([
      AuditLog.find(query)
        .populate('performedBy', 'name email')
        .populate('company', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      AuditLog.countDocuments(query),
    ]);

    return successResponse(res, {
      logs,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
}

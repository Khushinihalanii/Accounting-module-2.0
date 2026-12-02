import mongoose from 'mongoose';
import Role, { SYSTEM_PERMISSIONS } from '../models/Role.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import DeletedRole from '../models/DeletedRole.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import { ROLE_TEMPLATES, getTemplatePermissions } from '../config/roleTemplates.js';
import {
  getPermissionsRegistryPayload,
  getHighLevelPermissionsRegistryPayload,
  resolveModuleAssignmentsToPermissions,
  getAllRegisteredPermissions,
} from '../config/modulesRegistry.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  resolveAssignedCompanyIds,
  getRequestedCompanyId,
  isUserDocSuperAdmin,
  getRoleTier,
  validateAndFilterPermissionsForActor,
  clipPermissionsForContext,
} from '../utils/tenantScope.js';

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
    const { search, status, roleType, companyId } = req.query;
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

    if (search && search.trim()) {
      const reg = new RegExp(escapeRegex(search.trim()), 'i');
      andConditions.push({ $or: [{ name: reg }, { description: reg }, { key: reg }] });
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
        $or: [
          { company: { $in: targetCompanyIds } },
          { company: null, isSystem: true },
        ],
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

    const [totalRoles, activeRoles, inactiveRoles, totalAssignedUsers] = await Promise.all([
      Role.countDocuments(baseStatsFilter),
      Role.countDocuments({ ...baseStatsFilter, status: 'active' }),
      Role.countDocuments({ ...baseStatsFilter, status: 'inactive' }),
      User.countDocuments(userStatsFilter),
    ]);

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

    return successResponse(res, {
      roles: enrichedRoles,
      availablePermissions: req.isSuperAdmin
        ? SYSTEM_PERMISSIONS
        : Array.from(new Set(highLevelModules.flatMap((m) => m.allPermissions || []))),
      modules: scopedModules,
      highLevelModules,
      stats: {
        totalRoles,
        activeRoles,
        inactiveRoles,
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
    const { name, description, template, roleTemplate, permissions, status = 'active', company, companyId, assignedUserIds } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Role name is required.', 'VALIDATION_ERROR', 400);
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 100) {
      return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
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

    if (!req.isSuperAdmin && /^super[\s_-]*admin$/i.test(trimmedName)) {
      return errorResponse(
        res,
        'Reserved role name: Cannot create a role named Super Admin.',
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
    } else if (Array.isArray(resolvedIncomingPermissions) && resolvedIncomingPermissions.length === 0) {
      return errorResponse(res, 'At least one permission must be selected.', 'VALIDATION_ERROR', 400);
    } else {
      const chosenTemplate = template || roleTemplate || trimmedName;
      const rawTemplate = getTemplatePermissions(chosenTemplate);
      candidatePermissions = clipPermissionsForContext({
        permissions: rawTemplate,
        isSuperAdmin: req.isSuperAdmin,
        userPermissions: req.userPermissions,
        company: companyDoc,
        systemSettings: settings,
      });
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

    const role = new Role({
      name: trimmedName,
      key: uniqueKey,
      description: description ? description.trim() : '',
      status: ['active', 'inactive'].includes(status) ? status : 'active',
      permissions: candidatePermissions,
      isSystem: false,
      company: targetCompanyId || null,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await role.save();

    let assignedCount = 0;
    if (Array.isArray(assignedUserIds) && assignedUserIds.length > 0) {
      const updateResult = await User.updateMany(
        { _id: { $in: assignedUserIds } },
        { $addToSet: { roles: role._id } }
      );
      assignedCount = updateResult.modifiedCount || 0;
    }

    await AuditLog.create({
      action: 'ROLE_CREATED',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      details: {
        key: role.key,
        status: role.status,
        permissionsCount: role.permissions.length,
        initialAssignedUsers: assignedCount,
      },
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
    const { name, description, permissions, status, assignedUserIds } = req.body;

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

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

    if (description !== undefined) {
      role.description = description ? description.trim() : '';
    }

    if (status && ['active', 'inactive'].includes(status)) {
      if (role.isSystem && status === 'inactive') {
        return errorResponse(res, 'System roles cannot be deactivated.', 'FORBIDDEN', 403);
      }
      role.status = status;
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
      const check = validateAndFilterPermissionsForActor({
        permissions: resolvedUpdatedPermissions,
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

    role.updatedBy = req.user._id;
    await role.save();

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

      await User.updateMany(
        { _id: { $in: assignedUserIds } },
        { $addToSet: { roles: role._id } }
      );

      const pullFilter = { roles: role._id, _id: { $nin: assignedUserIds } };
      if (!req.isSuperAdmin && role.company) {
        pullFilter.assignedCompanies = role.company;
      }
      await User.updateMany(pullFilter, { $pull: { roles: role._id } });
    }

    const assignedCount = await User.countDocuments({ roles: role._id });

    await AuditLog.create({
      action: 'ROLE_UPDATED',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      details: {
        status: role.status,
        permissionsCount: role.permissions.length,
        assignedUserCount: assignedCount,
      },
    });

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

    const newRole = new Role({
      name: newName,
      key: uniqueKey,
      description:
        description !== undefined
          ? description.trim()
          : sourceRole.description
            ? `Cloned from ${sourceRole.name}. ${sourceRole.description}`
            : `Cloned from ${sourceRole.name}.`,
      status: 'active',
      permissions: allowedPermissions,
      isSystem: false,
      company: targetCompanyId || null,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await newRole.save();

    await AuditLog.create({
      action: 'ROLE_DUPLICATED',
      targetId: newRole._id,
      targetName: newRole.name,
      company: newRole.company,
      performedBy: req.user._id,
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

    role.status = status;
    role.updatedBy = req.user._id;
    await role.save();

    const assignedUserCount = await User.countDocuments({ roles: role._id });

    await AuditLog.create({
      action: 'ROLE_STATUS_CHANGED',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      details: { status, assignedUserCount },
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

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    if (!req.isSuperAdmin) {
      if (role.isSystem || role.key === 'super_admin' || !role.company) {
        return errorResponse(res, 'System roles cannot be deleted by Company Admin.', 'FORBIDDEN', 403);
      }
      if (!assignedCompanyIds.includes(role.company.toString())) {
        return errorResponse(res, 'Cross-company role deletion denied.', 'FORBIDDEN', 403);
      }
    }

    const assignedUsers = await User.find({ roles: role._id }).select('name email');
    const isForced = force === 'true' || force === true || unassign === 'true' || unassign === true;

    if (assignedUsers.length > 0 && !isForced) {
      const userNames = assignedUsers.map((u) => u.name || u.email).slice(0, 5).join(', ');
      const extra = assignedUsers.length > 5 ? ` and ${assignedUsers.length - 5} more` : '';
      return errorResponse(
        res,
        `Cannot delete role "${role.name}" because it is currently assigned to ${assignedUsers.length} user(s) (${userNames}${extra}). Please reassign or remove these user assignments in User Management before deleting this role, or confirm unassignment to delete.`,
        'PROTECTED_REFERENCE',
        400,
        {
          assignedCount: assignedUsers.length,
          assignedUsers: assignedUsers.map((u) => ({ id: u._id, name: u.name, email: u.email })),
          canForce: true,
        }
      );
    }

    if (role.key === 'super_admin') {
      return errorResponse(res, 'Super Admin role cannot be deleted.', 'FORBIDDEN', 403);
    }

    if (assignedUsers.length > 0) {
      await User.updateMany({ roles: role._id }, { $pull: { roles: role._id } });
    }

    await Role.findByIdAndDelete(role._id);

    if (role.isSystem) {
      await DeletedRole.findOneAndUpdate(
        { key: role.key },
        { key: role.key, name: role.name, deletedBy: req.user._id, deletedAt: new Date() },
        { upsert: true }
      );
    }

    await AuditLog.create({
      action: 'ROLE_DELETED',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
      details: {
        key: role.key,
        isSystem: role.isSystem,
        unassignedUsersCount: assignedUsers.length,
      },
    });

    const unassignMsg =
      assignedUsers.length > 0
        ? ` and automatically unassigned from ${assignedUsers.length} user account(s)`
        : '';

    return successResponse(res, {
      message: `Role "${role.name}" has been permanently deleted${unassignMsg}.`,
      roleId: role._id,
      unassignedCount: assignedUsers.length,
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
      { $addToSet: { roles: role._id } }
    );

    const pullFilter = { roles: role._id, _id: { $nin: userIds } };
    if (!req.isSuperAdmin) {
      pullFilter.assignedCompanies = role.company ? role.company : { $in: assignedCompanyIds };
    }
    await User.updateMany(pullFilter, { $pull: { roles: role._id } });

    const countFilter = { roles: role._id };
    if (!req.isSuperAdmin) {
      countFilter.assignedCompanies = role.company ? role.company : { $in: assignedCompanyIds };
    }
    const assignedCount = await User.countDocuments(countFilter);

    await AuditLog.create({
      action: 'ROLE_USERS_ASSIGNED',
      targetId: role._id,
      targetName: role.name,
      company: role.company,
      performedBy: req.user._id,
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

import Role, { SYSTEM_PERMISSIONS, SAFE_DEFAULT_PERMISSIONS } from '../models/Role.js';
import { ROLE_TEMPLATES, getTemplatePermissions, detectTemplateKey } from '../config/roleTemplates.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import DeletedRole from '../models/DeletedRole.js';
import { getPermissionsRegistryPayload, getAllRegisteredPermissions } from '../config/modulesRegistry.js';
import { successResponse, errorResponse } from '../utils/response.js';

// Helper to escape regex special characters
function escapeRegex(string) {
  return string.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}

// Helper to slugify role name to key
function slugifyRoleName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Returns dynamic permissions and module registry
 */
export async function getPermissionsRegistry(req, res, next) {
  try {
    const modules = getPermissionsRegistryPayload();
    const allPermissions = getAllRegisteredPermissions();
    return successResponse(res, {
      modules,
      allPermissions,
      totalModules: modules.length,
      totalPermissions: allPermissions.length,
      templates: ROLE_TEMPLATES,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * List all roles accessible to current user with stats and counts
 */

/**
 * Returns predefined role templates policy
 */
export async function getRoleTemplates(req, res, next) {
  try {
    return successResponse(res, { templates: ROLE_TEMPLATES });
  } catch (err) {
    next(err);
  }
}
export async function listRoles(req, res, next) {
  try {
    const { search, status, roleType, companyId } = req.query;
    const query = {};

    if (status && ['active', 'inactive'].includes(status)) {
      query.status = status;
    }

    if (roleType === 'system') {
      query.isSystem = true;
    } else if (roleType === 'custom') {
      query.isSystem = false;
    }

    if (search && search.trim()) {
      const reg = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: reg }, { description: reg }, { key: reg }];
    }

    if (companyId) {
      query.$or = [{ company: companyId }, { company: null }];
    }

    const roles = await Role.find(query)
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .sort({ isSystem: -1, name: 1 });

    // Aggregate user assignment counts for each role
    const roleIds = roles.map((r) => r._id);
    const userRoleCounts = await User.aggregate([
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
      doc.assignedUserCount = countMap.get(role._id.toString()) || 0;
      return doc;
    });

    // Calculate global stats across accessible roles
    const [totalRoles, activeRoles, inactiveRoles, totalAssignedUsers] = await Promise.all([
      Role.countDocuments(),
      Role.countDocuments({ status: 'active' }),
      Role.countDocuments({ status: 'inactive' }),
      User.countDocuments({ roles: { $exists: true, $not: { $size: 0 } } }),
    ]);

    return successResponse(res, {
      roles: enrichedRoles,
      availablePermissions: SYSTEM_PERMISSIONS,
      modules: getPermissionsRegistryPayload(),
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
 * Retrieve one role by ID with populated assigned users
 */
export async function getRole(req, res, next) {
  try {
    const { id } = req.params;
    const role = await Role.findById(id)
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    // Fetch users assigned to this role
    const assignedUsers = await User.find({ roles: role._id })
      .select('name email status assignedCompanies lastLoginAt')
      .populate('assignedCompanies', 'name');

    const roleDoc = role.toObject();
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
 * Create a new custom role with strict validation and privilege escalation checks
 */
export async function createRole(req, res, next) {
  try {
    const { name, description, template, roleTemplate, permissions, status = 'active', company, assignedUserIds } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Role name is required.', 'VALIDATION_ERROR', 400);
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 100) {
      return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
    }

    // Validate duplicate name within scope
    const nameQuery = {
      name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i'),
    };
    if (company) {
      nameQuery.company = company;
    } else {
      nameQuery.company = null;
    }

    const existingName = await Role.findOne(nameQuery);
    if (existingName) {
      return errorResponse(
        res,
        `A role with the name "${trimmedName}" already exists in this scope.`,
        'DUPLICATE_RECORD',
        409
      );
    }

    // Generate unique slug key
    let baseKey = slugifyRoleName(trimmedName);
    if (!baseKey) baseKey = 'role';
    let uniqueKey = baseKey;
    let counter = 1;
    while (await Role.findOne({ key: uniqueKey })) {
      uniqueKey = `${baseKey}_${counter++}`;
    }

    // Resolve permissions from explicit array or automatically from centralized template policy
    let finalPermissions;
    if (Array.isArray(permissions) && permissions.length > 0) {
      const invalid = permissions.filter((p) => !SYSTEM_PERMISSIONS.includes(p));
      if (invalid.length > 0) {
        return errorResponse(
          res,
          `Invalid permissions specified: ${invalid.join(', ')}`,
          'VALIDATION_ERROR',
          400
        );
      }
      finalPermissions = Array.from(new Set(permissions));
    } else {
      const chosenTemplate = template || roleTemplate || trimmedName;
      finalPermissions = getTemplatePermissions(chosenTemplate);
    }

    // Privilege escalation check: non-super-admins cannot grant permissions they do not possess
    if (!req.isSuperAdmin) {
      const unauthorized = finalPermissions.filter((p) => !req.userPermissions.includes(p));
      if (unauthorized.length > 0) {
        return errorResponse(
          res,
          `Privilege escalation detected: You cannot grant permissions you do not possess (${unauthorized.join(', ')}).`,
          'FORBIDDEN',
          403
        );
      }
    }

    const role = new Role({
      name: trimmedName,
      key: uniqueKey,
      description: description ? description.trim() : '',
      status: ['active', 'inactive'].includes(status) ? status : 'active',
      permissions: finalPermissions,
      isSystem: false,
      company: company || null,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await role.save();

    // Assign initial users if specified
    let assignedCount = 0;
    if (Array.isArray(assignedUserIds) && assignedUserIds.length > 0) {
      const updateResult = await User.updateMany(
        { _id: { $in: assignedUserIds } },
        { $addToSet: { roles: role._id } }
      );
      assignedCount = updateResult.modifiedCount || 0;
    }

    // Record audit log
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

    const roleDoc = role.toObject();
    roleDoc.assignedUserCount = assignedCount;

    return successResponse(res, { role: roleDoc }, 201);
  } catch (err) {
    next(err);
  }
}

/**
 * Update an existing custom role with validation and assignment synchronization
 */
export async function updateRole(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description, permissions, status, assignedUserIds } = req.body;

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    // System roles protection: prevent renaming, key altering, or deactivating
    if (role.isSystem) {
      if (status === 'inactive') {
        return errorResponse(res, 'System roles cannot be deactivated.', 'FORBIDDEN', 403);
      }
      if (name && name.trim() !== role.name) {
        return errorResponse(res, 'System role names cannot be modified.', 'FORBIDDEN', 403);
      }
    }

    // Validate updated name uniqueness if provided
    if (name && name.trim()) {
      const trimmedName = name.trim();
      if (trimmedName.length > 100) {
        return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
      }

      if (trimmedName.toLowerCase() !== role.name.toLowerCase()) {
        const nameQuery = {
          _id: { $ne: role._id },
          name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i'),
          company: role.company,
        };
        const existingName = await Role.findOne(nameQuery);
        if (existingName) {
          return errorResponse(
            res,
            `A role with the name "${trimmedName}" already exists.`,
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

    // Validate updated permissions or explicit template reapplication
    if (permissions !== undefined && Array.isArray(permissions)) {
      const invalid = permissions.filter((p) => !SYSTEM_PERMISSIONS.includes(p));
      if (invalid.length > 0) {
        return errorResponse(
          res,
          `Invalid permissions specified: ${invalid.join(', ')}`,
          'VALIDATION_ERROR',
          400
        );
      }

      if (!req.isSuperAdmin) {
        const unauthorized = permissions.filter((p) => !req.userPermissions.includes(p));
        if (unauthorized.length > 0) {
          return errorResponse(
            res,
            `Privilege escalation detected: You cannot delegate permissions you do not possess (${unauthorized.join(', ')}).`,
            'FORBIDDEN',
            403
          );
        }
      }

      role.permissions = Array.from(new Set(permissions));
    } else if (req.body.applyTemplate && (req.body.template || req.body.roleTemplate)) {
      const chosenTemplate = req.body.template || req.body.roleTemplate;
      const templatePerms = getTemplatePermissions(chosenTemplate);

      if (!req.isSuperAdmin) {
        const unauthorized = templatePerms.filter((p) => !req.userPermissions.includes(p));
        if (unauthorized.length > 0) {
          return errorResponse(
            res,
            `Privilege escalation detected: You cannot delegate permissions you do not possess (${unauthorized.join(', ')}).`,
            'FORBIDDEN',
            403
          );
        }
      }

      role.permissions = templatePerms;
    }

    role.updatedBy = req.user._id;
    await role.save();

    // Synchronize user assignments if provided
    if (Array.isArray(assignedUserIds)) {
      // Protect last active super admin if updating super_admin role assignments
      if (role.key === 'super_admin') {
        const activeUsersCount = await User.countDocuments({
          _id: { $in: assignedUserIds },
          status: 'active',
        });
        if (activeUsersCount === 0) {
          return errorResponse(res, 'Cannot remove all active users from Super Admin role.', 'LAST_SUPER_ADMIN', 400);
        }
      }

      // Add role to selected users
      await User.updateMany(
        { _id: { $in: assignedUserIds } },
        { $addToSet: { roles: role._id } }
      );

      // Remove role from users NOT in selected list
      await User.updateMany(
        { roles: role._id, _id: { $nin: assignedUserIds } },
        { $pull: { roles: role._id } }
      );
    }

    const assignedCount = await User.countDocuments({ roles: role._id });

    // Record audit log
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

    const roleDoc = role.toObject();
    roleDoc.assignedUserCount = assignedCount;

    return successResponse(res, { role: roleDoc });
  } catch (err) {
    next(err);
  }
}

/**
 * Duplicate an existing role into a new custom role
 */
export async function duplicateRole(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description } = req.body;

    const sourceRole = await Role.findById(id);
    if (!sourceRole) {
      return errorResponse(res, 'Source role not found.', 'NOT_FOUND', 404);
    }

    const newName = (name && name.trim()) || `Copy of ${sourceRole.name}`;
    if (newName.length > 100) {
      return errorResponse(res, 'Role name cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
    }

    // Check duplicate name
    const existing = await Role.findOne({
      name: new RegExp(`^${escapeRegex(newName)}$`, 'i'),
      company: sourceRole.company,
    });
    if (existing) {
      return errorResponse(
        res,
        `A role with the name "${newName}" already exists. Please choose a different name.`,
        'DUPLICATE_RECORD',
        409
      );
    }

    let baseKey = slugifyRoleName(newName);
    if (!baseKey) baseKey = 'role_copy';
    let uniqueKey = baseKey;
    let counter = 1;
    while (await Role.findOne({ key: uniqueKey })) {
      uniqueKey = `${baseKey}_${counter++}`;
    }

    // Clip permissions to acting user's permissions if not Super Admin
    let allowedPermissions = [...sourceRole.permissions];
    if (!req.isSuperAdmin) {
      allowedPermissions = allowedPermissions.filter((p) => req.userPermissions.includes(p));
    }

    const newRole = new Role({
      name: newName,
      key: uniqueKey,
      description: description !== undefined ? description.trim() : (sourceRole.description ? `Cloned from ${sourceRole.name}. ${sourceRole.description}` : ''),
      status: 'active',
      permissions: allowedPermissions,
      isSystem: false,
      company: sourceRole.company || null,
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

    const roleDoc = newRole.toObject();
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

    const roleDoc = role.toObject();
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
 * Delete a custom role (safeguarded against system roles and assigned users)
 */
export async function deleteRole(req, res, next) {
  try {
    const { id } = req.params;
    const { force, unassign } = req.query;

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    // Check if role is currently assigned to any users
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

    // Clean up any references in User.roles (unassigns all users from this role)
    if (assignedUsers.length > 0) {
      await User.updateMany({ roles: role._id }, { $pull: { roles: role._id } });
    }

    // Permanently delete role from MongoDB
    await Role.findByIdAndDelete(role._id);

    // Track deleted role key to prevent automatic recreation on restart/seeding
    await DeletedRole.findOneAndUpdate(
      { key: role.key },
      { key: role.key, name: role.name, deletedBy: req.user._id, deletedAt: new Date() },
      { upsert: true }
    );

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

    const unassignMsg = assignedUsers.length > 0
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
 * Retrieve users assigned to a role
 */
export async function getRoleUsers(req, res, next) {
  try {
    const { id } = req.params;
    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    const users = await User.find({ roles: role._id })
      .select('name email status assignedCompanies lastLoginAt')
      .populate('assignedCompanies', 'name');

    return successResponse(res, { users, total: users.length });
  } catch (err) {
    next(err);
  }
}

/**
 * Assign / update users for a role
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

    // If assigning Super Admin role, only Super Admin can do so
    if (role.key === 'super_admin' && !req.isSuperAdmin) {
      return errorResponse(res, 'Only a Super Admin can assign the Super Admin role.', 'FORBIDDEN', 403);
    }

    // Prevent removing last Super Admin
    if (role.key === 'super_admin') {
      const activeUsersCount = await User.countDocuments({
        _id: { $in: userIds },
        status: 'active',
      });
      if (activeUsersCount === 0) {
        return errorResponse(res, 'Cannot remove the last active Super Admin.', 'LAST_SUPER_ADMIN', 400);
      }
    }

    // Add role to selected users
    await User.updateMany(
      { _id: { $in: userIds } },
      { $addToSet: { roles: role._id } }
    );

    // Remove role from users NOT in selected list
    await User.updateMany(
      { roles: role._id, _id: { $nin: userIds } },
      { $pull: { roles: role._id } }
    );

    const assignedCount = await User.countDocuments({ roles: role._id });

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

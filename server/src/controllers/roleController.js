import Role, { SYSTEM_PERMISSIONS, SAFE_DEFAULT_PERMISSIONS } from '../models/Role.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function listRoles(req, res, next) {
  try {
    const roles = await Role.find().sort({ isSystem: -1, name: 1 });
    return successResponse(res, {
      roles,
      availablePermissions: SYSTEM_PERMISSIONS,
    });
  } catch (err) {
    next(err);
  }
}

export async function createRole(req, res, next) {
  try {
    const { name, key, description, permissions } = req.body;

    if (!name || !key) {
      return errorResponse(res, 'Role name and key are required.', 'VALIDATION_ERROR', 400);
    }

    const normalizedKey = key.trim().toLowerCase();
    const existing = await Role.findOne({ key: normalizedKey });
    if (existing) {
      return errorResponse(res, 'A role with this key already exists.', 'DUPLICATE_RECORD', 409);
    }

    let finalPermissions = [...SAFE_DEFAULT_PERMISSIONS];

    // Validate permissions against available permissions if explicitly provided
    if (Array.isArray(permissions)) {
      const invalid = permissions.filter((p) => !SYSTEM_PERMISSIONS.includes(p));
      if (invalid.length > 0) {
        return errorResponse(
          res,
          `Invalid permissions specified: ${invalid.join(', ')}`,
          'VALIDATION_ERROR',
          400
        );
      }
      // New custom roles inherit safe view defaults; explicit permissions augment them
      finalPermissions = Array.from(new Set([...SAFE_DEFAULT_PERMISSIONS, ...permissions]));
    }

    const role = new Role({
      name: name.trim(),
      key: normalizedKey,
      description: description || '',
      permissions: finalPermissions,
      isSystem: false,
    });

    await role.save();
    return successResponse(res, { role }, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateRole(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description, permissions } = req.body;

    const role = await Role.findById(id);
    if (!role) {
      return errorResponse(res, 'Role not found.', 'NOT_FOUND', 404);
    }

    if (name) role.name = name.trim();
    if (description !== undefined) role.description = description;

    if (permissions !== undefined) {
      // Validate permissions
      const invalid = permissions.filter((p) => !SYSTEM_PERMISSIONS.includes(p));
      if (invalid.length > 0) {
        return errorResponse(
          res,
          `Invalid permissions specified: ${invalid.join(', ')}`,
          'VALIDATION_ERROR',
          400
        );
      }
      role.permissions = permissions;
    }

    await role.save();
    return successResponse(res, { role });
  } catch (err) {
    next(err);
  }
}

import User from '../models/User.js';
import Role, { SAFE_DEFAULT_PERMISSIONS } from '../models/Role.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import { expandEffectivePermissions } from '../config/modulesRegistry.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function listUsers(req, res, next) {
  try {
    const { search, status, page = 1, limit = 50 } = req.query;
    const query = {};

    if (status) {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const [users, total] = await Promise.all([
      User.find(query)
        .populate('roles')
        .populate('assignedCompanies', 'name mailingName')
        .populate('assignedBranches', 'name code city company')
        .populate('defaultBranch', 'name code city')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit, 10)),
      User.countDocuments(query),
    ]);

    return successResponse(res, {
      users,
      pagination: {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total,
        pages: Math.ceil(total / parseInt(limit, 10)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createUser(req, res, next) {
  try {
    const {
      name,
      email,
      password,
      roles,
      assignedCompanies,
      assignedBranches,
      defaultBranch,
      allBranchesAccess,
      permissionOverrides,
    } = req.body;

    if (!name || !email || !password) {
      return errorResponse(res, 'Name, email, and password are required.', 'VALIDATION_ERROR', 400);
    }

    if (password.length < 8) {
      return errorResponse(res, 'Password must be at least 8 characters long.', 'VALIDATION_ERROR', 400);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return errorResponse(res, 'A user with this email address already exists.', 'DUPLICATE_RECORD', 409);
    }

    // Role checks: Non-super-admins cannot assign the super_admin role
    if (Array.isArray(roles) && roles.length > 0) {
      const roleDocs = await Role.find({ _id: { $in: roles } });
      const hasSuperAdminRole = roleDocs.some((r) => r.key === 'super_admin');
      if (hasSuperAdminRole && !req.isSuperAdmin) {
        return errorResponse(
          res,
          'Unauthorized privilege escalation: Only a Super Admin can assign the Super Admin role.',
          'FORBIDDEN',
          403
        );
      }
    }

    // Privilege escalation check on custom permission overrides:
    // Non-super-admins cannot grant permissions that they themselves do not possess
    if (Array.isArray(permissionOverrides) && permissionOverrides.length > 0 && !req.isSuperAdmin) {
      const positiveOverrides = permissionOverrides
        .filter((p) => typeof p === 'string' && !p.startsWith('-'))
        .map((p) => p.trim());
      const unauthorized = positiveOverrides.filter((p) => !req.userPermissions.includes(p));
      if (unauthorized.length > 0) {
        return errorResponse(
          res,
          `Privilege escalation detected: You cannot delegate permissions you do not possess (${unauthorized.join(', ')}).`,
          'FORBIDDEN',
          403
        );
      }
    }

    // Validate assigned companies if provided
    if (Array.isArray(assignedCompanies) && assignedCompanies.length > 0) {
      const validCompanies = await Company.find({ _id: { $in: assignedCompanies } });
      if (validCompanies.length !== assignedCompanies.length) {
        return errorResponse(res, 'One or more assigned companies do not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    // Validate assigned branches if provided
    if (Array.isArray(assignedBranches) && assignedBranches.length > 0) {
      const validBranches = await Branch.find({ _id: { $in: assignedBranches } });
      if (validBranches.length !== assignedBranches.length) {
        return errorResponse(res, 'One or more assigned branches do not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    // Validate default branch if provided
    if (defaultBranch) {
      const validDefault = await Branch.findById(defaultBranch);
      if (!validDefault) {
        return errorResponse(res, 'Specified default branch does not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    // Privilege escalation check on allBranchesAccess: only Super Admin or allBranches user can grant it
    if (allBranchesAccess === true && !req.isSuperAdmin && !req.canAccessAllBranches) {
      return errorResponse(
        res,
        'Privilege escalation detected: Only a Super Admin or administrator with all-branches access can grant all-branches access.',
        'FORBIDDEN',
        403
      );
    }

    const user = new User({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: password,
      roles: roles || [],
      assignedCompanies: assignedCompanies || [],
      assignedBranches: assignedBranches || [],
      defaultBranch: defaultBranch || null,
      allBranchesAccess: Boolean(allBranchesAccess),
      permissionOverrides: permissionOverrides || [],
      status: 'active',
    });

    await user.save();
    const populated = await User.findById(user._id)
      .populate('roles')
      .populate('assignedCompanies', 'name')
      .populate('assignedBranches', 'name code city')
      .populate('defaultBranch', 'name code');

    return successResponse(res, { user: populated }, 201);
  } catch (err) {
    next(err);
  }
}

export async function getUser(req, res, next) {
  try {
    const user = await User.findById(req.params.id)
      .populate('roles')
      .populate('assignedCompanies', 'name mailingName')
      .populate('assignedBranches', 'name code city company')
      .populate('defaultBranch', 'name code city');

    if (!user) {
      return errorResponse(res, 'User not found.', 'NOT_FOUND', 404);
    }

    const rawPermissions = [];
    const revokedPermissions = new Set();

    (user.roles || []).forEach((r) => {
      if (r && r.status !== 'inactive') {
        (r.permissions || []).forEach((p) => rawPermissions.push(p));
      }
    });

    (user.permissionOverrides || []).forEach((p) => {
      if (typeof p === 'string') {
        if (p.startsWith('-')) {
          revokedPermissions.add(p.slice(1).trim());
        } else {
          rawPermissions.push(p.trim());
        }
      }
    });

    // Role permissions are source of truth

    const expanded = expandEffectivePermissions(rawPermissions);
    const effectivePermissions = expanded.filter((p) => !revokedPermissions.has(p));

    const userDoc = user.toObject();
    userDoc.effectivePermissions = effectivePermissions;

    return successResponse(res, { user: userDoc });
  } catch (err) {
    next(err);
  }
}

export async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const {
      name,
      roles,
      assignedCompanies,
      assignedBranches,
      defaultBranch,
      allBranchesAccess,
      permissionOverrides,
      password,
    } = req.body;

    const user = await User.findById(id).populate('roles');
    if (!user) {
      return errorResponse(res, 'User not found.', 'NOT_FOUND', 404);
    }

    // Check if target user is super_admin and this action changes their role or removes it
    const isTargetSuperAdmin = user.roles.some((r) => r.key === 'super_admin');

    if (roles !== undefined) {
      // Role checks: Non-super-admins cannot assign or remove super_admin
      const roleDocs = await Role.find({ _id: { $in: roles } });
      const willBeSuperAdmin = roleDocs.some((r) => r.key === 'super_admin');

      if (willBeSuperAdmin && !req.isSuperAdmin) {
        return errorResponse(res, 'Only a Super Admin can assign the Super Admin role.', 'FORBIDDEN', 403);
      }

      // If user was Super Admin and won't be, ensure we're not removing the last Super Admin
      if (isTargetSuperAdmin && !willBeSuperAdmin) {
        const superAdminRole = await Role.findOne({ key: 'super_admin' });
        const activeCount = await User.countDocuments({
          _id: { $ne: user._id },
          roles: superAdminRole._id,
          status: 'active',
        });
        if (activeCount === 0) {
          return errorResponse(res, 'Cannot remove the last active Super Admin.', 'LAST_SUPER_ADMIN', 400);
        }
      }

      user.roles = roles;
    }

    // Privilege escalation check on permission overrides
    if (permissionOverrides !== undefined) {
      if (Array.isArray(permissionOverrides) && permissionOverrides.length > 0 && !req.isSuperAdmin) {
        const positiveOverrides = permissionOverrides
          .filter((p) => typeof p === 'string' && !p.startsWith('-'))
          .map((p) => p.trim());
        const unauthorized = positiveOverrides.filter((p) => !req.userPermissions.includes(p));
        if (unauthorized.length > 0) {
          return errorResponse(
            res,
            `Privilege escalation detected: You cannot delegate permissions you do not possess (${unauthorized.join(', ')}).`,
            'FORBIDDEN',
            403
          );
        }
      }
      user.permissionOverrides = permissionOverrides;
    }

    // Validate assigned branches if provided
    if (assignedBranches !== undefined && Array.isArray(assignedBranches) && assignedBranches.length > 0) {
      const validBranches = await Branch.find({ _id: { $in: assignedBranches } });
      if (validBranches.length !== assignedBranches.length) {
        return errorResponse(res, 'One or more assigned branches do not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    // Validate default branch if provided
    if (defaultBranch !== undefined && defaultBranch !== null && defaultBranch !== '') {
      const validDefault = await Branch.findById(defaultBranch);
      if (!validDefault) {
        return errorResponse(res, 'Specified default branch does not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    // Privilege escalation check on allBranchesAccess
    if (allBranchesAccess !== undefined && allBranchesAccess !== user.allBranchesAccess) {
      if (!req.isSuperAdmin && !req.canAccessAllBranches) {
        return errorResponse(
          res,
          'Privilege escalation detected: Only a Super Admin or administrator with all-branches access can modify all-branches access.',
          'FORBIDDEN',
          403
        );
      }
      user.allBranchesAccess = Boolean(allBranchesAccess);
    }

    if (name) user.name = name.trim();
    if (assignedCompanies !== undefined) user.assignedCompanies = assignedCompanies;
    if (assignedBranches !== undefined) user.assignedBranches = assignedBranches;
    if (defaultBranch !== undefined) user.defaultBranch = defaultBranch || null;
    if (password && password.length >= 8) {
      user.passwordHash = password;
    }

    await user.save();
    const updated = await User.findById(user._id)
      .populate('roles')
      .populate('assignedCompanies', 'name')
      .populate('assignedBranches', 'name code city')
      .populate('defaultBranch', 'name code');

    return successResponse(res, { user: updated });
  } catch (err) {
    next(err);
  }
}

export async function updateUserStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'disabled'].includes(status)) {
      return errorResponse(res, "Status must be either 'active' or 'disabled'.", 'VALIDATION_ERROR', 400);
    }

    const user = await User.findById(id).populate('roles');
    if (!user) {
      return errorResponse(res, 'User not found.', 'NOT_FOUND', 404);
    }

    // Protect against disabling the last active Super Admin
    const isSuperAdmin = user.roles.some((r) => r.key === 'super_admin');
    if (isSuperAdmin && status === 'disabled') {
      const superAdminRole = await Role.findOne({ key: 'super_admin' });
      const activeCount = await User.countDocuments({
        _id: { $ne: user._id },
        roles: superAdminRole._id,
        status: 'active',
      });
      if (activeCount === 0) {
        return errorResponse(res, 'Cannot disable the last active Super Admin.', 'LAST_SUPER_ADMIN', 400);
      }
    }

    user.status = status;
    await user.save({ validateBeforeSave: false });

    return successResponse(res, {
      message: `User status updated to ${status}.`,
      user: { id: user._id, status: user.status },
    });
  } catch (err) {
    next(err);
  }
}

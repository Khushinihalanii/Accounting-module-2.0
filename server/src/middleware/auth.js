import { verifyToken } from '../utils/token.js';
import User from '../models/User.js';
import { expandEffectivePermissions } from '../config/modulesRegistry.js';
import { errorResponse } from '../utils/response.js';

export async function authenticate(req, res, next) {
  try {
    let token = null;

    // Check Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.cookies && req.cookies.fids_token) {
      token = req.cookies.fids_token;
    }

    if (!token) {
      return errorResponse(res, 'Authentication required. No token provided.', 'UNAUTHORIZED', 401);
    }

    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).populate('roles');

    if (!user) {
      return errorResponse(res, 'User account no longer exists.', 'UNAUTHORIZED', 401);
    }

    if (user.status !== 'active') {
      return errorResponse(res, 'User account has been disabled. Access denied.', 'ACCOUNT_DISABLED', 403);
    }

    // Collect all permissions from assigned ACTIVE roles
    const rawPermissions = [];
    const revokedPermissions = new Set();
    let isSuperAdmin = false;
    let hasActiveRole = false;

    if (Array.isArray(user.roles)) {
      for (const role of user.roles) {
        if (!role) continue;
        // Inactive roles must not grant access to users
        if (role.status === 'inactive') continue;

        hasActiveRole = true;
        if (role.key === 'super_admin') {
          isSuperAdmin = true;
        }
        if (Array.isArray(role.permissions)) {
          role.permissions.forEach((p) => rawPermissions.push(p));
        }
      }
    }

    // Process manual overrides (positive additions and negative '-' revocations) if present
    if (Array.isArray(user.permissionOverrides)) {
      user.permissionOverrides.forEach((p) => {
        if (typeof p === 'string') {
          if (p.startsWith('-')) {
            revokedPermissions.add(p.slice(1).trim());
          } else {
            rawPermissions.push(p.trim());
          }
        }
      });
    }

    // Expand effective permissions dynamically and exclude explicitly revoked permissions
    const expanded = expandEffectivePermissions(rawPermissions);
    const effectivePermissions = expanded.filter((p) => !revokedPermissions.has(p));

    req.user = user;
    req.userPermissions = effectivePermissions;
    req.isSuperAdmin = isSuperAdmin;
    req.hasActiveRole = hasActiveRole;

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return errorResponse(res, 'Authentication token expired.', 'TOKEN_EXPIRED', 401);
    }
    return errorResponse(res, 'Invalid authentication token.', 'UNAUTHORIZED', 401);
  }
}

export function requirePermission(...permissions) {
  const flatPerms = permissions.flat(Infinity);
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }

    // Super Admin bypasses individual permission checks
    if (req.isSuperAdmin) {
      return next();
    }

    const userPerms = Array.isArray(req.userPermissions) ? req.userPermissions : [];

    // Check if user has any of the requested permissions or the respective module.manage permission
    const hasPermission = flatPerms.some((perm) => {
      if (typeof perm !== 'string') return false;
      if (userPerms.includes(perm)) return true;
      const [mod] = perm.split('.');
      if (mod && userPerms.includes(`${mod}.manage`)) return true;
      return false;
    });

    if (!hasPermission) {
      return errorResponse(
        res,
        `Forbidden. Required permission: ${flatPerms.join(' or ')}.`,
        'FORBIDDEN',
        403
      );
    }

    next();
  };
}


export function requireSuperAdmin(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (!req.isSuperAdmin) {
    return errorResponse(res, 'Forbidden. Only Super Admin has permission to edit vouchers.', 'FORBIDDEN', 403);
  }
  next();
}

export function requireCompanyAccess(paramKey = 'companyId') {
  // Direct middleware usage: router.use(requireCompanyAccess)
  if (paramKey && typeof paramKey === 'object' && paramKey.headers && typeof arguments[2] === 'function') {
    return _checkCompanyAccess(paramKey, arguments[1], arguments[2], 'companyId');
  }

  const key = typeof paramKey === 'string' ? paramKey : 'companyId';
  return (req, res, next) => {
    _checkCompanyAccess(req, res, next, key);
  };
}

function _checkCompanyAccess(req, res, next, paramKey) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }

  if (req.isSuperAdmin) {
    return next();
  }

  const companyId =
    req.params[paramKey] ||
    req.params.companyId ||
    req.params.id ||
    req.body?.company ||
    req.headers['x-company-id'];

  if (!companyId) {
    return errorResponse(res, 'Company ID is required for this operation.', 'BAD_REQUEST', 400);
  }

  const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
  if (!assigned.includes(companyId.toString())) {
    return errorResponse(
      res,
      'Access denied. You do not have permission to access records for this company.',
      'FORBIDDEN',
      403
    );
  }

  next();
}

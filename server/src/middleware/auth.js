import { verifyToken } from '../utils/token.js';
import User from '../models/User.js';
import { SAFE_DEFAULT_PERMISSIONS } from '../models/Role.js';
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
    const permissionSet = new Set();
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
          role.permissions.forEach((p) => permissionSet.add(p));
        }
      }
    }

    // Add manual overrides if any
    if (Array.isArray(user.permissionOverrides)) {
      user.permissionOverrides.forEach((p) => permissionSet.add(p));
    }

    // All company-authorized active users with active assigned roles inherit safe view defaults
    if (hasActiveRole && user.assignedCompanies && user.assignedCompanies.length > 0) {
      SAFE_DEFAULT_PERMISSIONS.forEach((p) => permissionSet.add(p));
    }

    req.user = user;
    req.userPermissions = Array.from(permissionSet);
    req.isSuperAdmin = isSuperAdmin;

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return errorResponse(res, 'Authentication token expired.', 'TOKEN_EXPIRED', 401);
    }
    return errorResponse(res, 'Invalid authentication token.', 'UNAUTHORIZED', 401);
  }
}

export function requirePermission(...permissions) {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }

    // Super Admin bypasses individual permission checks
    if (req.isSuperAdmin) {
      return next();
    }

    const hasPermission = permissions.some((perm) => req.userPermissions.includes(perm));
    if (!hasPermission) {
      return errorResponse(
        res,
        `Forbidden. Required permission: ${permissions.join(' or ')}.`,
        'FORBIDDEN',
        403
      );
    }

    next();
  };
}

export function requireCompanyAccess(paramKey = 'companyId') {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }

    if (req.isSuperAdmin) {
      return next();
    }

    const companyId =
      req.params[paramKey] ||
      req.params.id ||
      req.body.company ||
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
  };
}

import User from '../models/User.js';
import { SAFE_DEFAULT_PERMISSIONS } from '../models/Role.js';
import { expandEffectivePermissions } from '../config/modulesRegistry.js';
import { generateToken } from '../utils/token.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { bootstrapSuperAdmin, hasSuperAdmin } from '../services/bootstrapService.js';
import { env } from '../config/env.js';

export async function checkSetupStatus(req, res, next) {
  try {
    const isComplete = await hasSuperAdmin();
    return successResponse(res, { isSetupComplete: isComplete });
  } catch (err) {
    next(err);
  }
}

export async function setupSuperAdmin(req, res, next) {
  try {
    const isComplete = await hasSuperAdmin();
    if (isComplete) {
      return errorResponse(res, 'Super Admin account already exists. Setup endpoint is locked.', 'SETUP_LOCKED', 403);
    }

    const { name, email, password, setupKey } = req.body;
    if (!name || !email || !password || !setupKey) {
      return errorResponse(res, 'Name, email, password, and setupKey are all required.', 'VALIDATION_ERROR', 400);
    }

    if (password.length < 8) {
      return errorResponse(res, 'Password must be at least 8 characters long.', 'VALIDATION_ERROR', 400);
    }

    const user = await bootstrapSuperAdmin({ name, email, password, setupKey });
    const token = generateToken(user);

    res.cookie('fids_token', token, {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    return successResponse(
      res,
      {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          status: user.status,
          isSuperAdmin: true,
          roles: user.roles,
        },
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return errorResponse(res, 'Email and password are required.', 'VALIDATION_ERROR', 400);
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() })
      .select('+passwordHash')
      .populate('roles');

    if (!user) {
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    if (user.status !== 'active') {
      return errorResponse(res, 'Your account has been disabled. Please contact the administrator.', 'ACCOUNT_DISABLED', 403);
    }

    // Update last login timestamp
    user.lastLoginAt = new Date();
    await user.save({ validateBeforeSave: false });

    const token = generateToken(user);

    res.cookie('fids_token', token, {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    const isSuperAdmin = user.roles.some((r) => r.key === 'super_admin');
    const rawPermissions = [];
    const revokedPermissions = new Set();

    user.roles.forEach((r) => (r.permissions || []).forEach((p) => rawPermissions.push(p)));
    (user.permissionOverrides || []).forEach((p) => {
      if (typeof p === 'string') {
        if (p.startsWith('-')) {
          revokedPermissions.add(p.slice(1).trim());
        } else {
          rawPermissions.push(p.trim());
        }
      }
    });

    if (user.roles && user.roles.length > 0 && user.assignedCompanies && user.assignedCompanies.length > 0) {
      SAFE_DEFAULT_PERMISSIONS.forEach((p) => rawPermissions.push(p));
    }
    const permissions = expandEffectivePermissions(rawPermissions).filter((p) => !revokedPermissions.has(p));

    return successResponse(res, {
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        status: user.status,
        isSuperAdmin,
        roles: user.roles,
        permissions,
        assignedCompanies: user.assignedCompanies,
        lastLoginAt: user.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res) {
  res.clearCookie('fids_token');
  return successResponse(res, { message: 'Logged out successfully.' });
}

export async function getCurrentUser(req, res) {
  return successResponse(res, {
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      status: req.user.status,
      isSuperAdmin: req.isSuperAdmin,
      roles: req.user.roles,
      permissions: req.userPermissions,
      assignedCompanies: req.user.assignedCompanies,
      lastLoginAt: req.user.lastLoginAt,
    },
  });
}

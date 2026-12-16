import mongoose from 'mongoose';
import User from '../models/User.js';
import '../models/Role.js';
import '../models/Branch.js';
import AuditLog from '../models/AuditLog.js';
import { generateToken } from '../utils/token.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { verifyDbReady, classifyDbError, getDbReadinessInfo } from '../config/db.js';
import {
  bootstrapSuperAdmin,
  hasSuperAdmin,
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
} from '../services/bootstrapService.js';
import { env } from '../config/env.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import Company from '../models/Company.js';
import {
  isUserDocCompanyAdmin,
  isUserDocBreederSupervisor,
  resolveBreederApplicationRole,
  resolveAccountingApplicationRole,
  aggregateUserAuthorization,
  enforceEffectivePermissionsCeiling,
  buildNavigationModuleAccess,
  buildAvailableRoleContexts,
  resolveAssignedCompanyIds,
  getRequestedCompanyId,
  getRequestedRoleContext,
  getClientIp,
} from '../utils/tenantScope.js';
import { serializePublicSettings } from '../services/systemSettingsService.js';

function getAuthCookieOptions() {
  const isProd = env.nodeEnv === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
  };
}

function maskEmail(str) {
  if (!str || typeof str !== 'string') return 'unknown';
  const parts = str.split('@');
  if (parts.length === 2) {
    const name = parts[0];
    const maskedName = name.length <= 2 ? name[0] + '*' : name.slice(0, 2) + '*'.repeat(Math.max(1, name.length - 2));
    return `${maskedName}@${parts[1]}`;
  }
  return str.slice(0, 2) + '*'.repeat(Math.max(1, str.length - 2));
}

export async function checkSetupStatus(req, res, next) {
  try {
    const isComplete = await hasSuperAdmin();
    return successResponse(res, { isSetupComplete: isComplete });
  } catch (err) {
    if (
      err?.name === 'MongoNetworkError' ||
      err?.name === 'MongoServerSelectionError' ||
      err?.name === 'MongoNotConnectedError' ||
      String(err?.message || '').includes('buffering timed out')
    ) {
      const classified = classifyDbError(err);
      res.setHeader('Retry-After', '5');
      return errorResponse(res, classified.message, classified.category || 'DATABASE_UNAVAILABLE', 503);
    }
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
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof setupKey !== 'string' ||
      !name.trim() ||
      !email.trim() ||
      !password ||
      !setupKey
    ) {
      return errorResponse(res, 'Name, email, password, and setupKey are all required.', 'VALIDATION_ERROR', 400);
    }

    if (String(email).trim().toLowerCase() !== CANONICAL_SUPER_ADMIN_EMAIL) {
      return errorResponse(
        res,
        `Only the canonical Super Admin email (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) is supported.`,
        'VALIDATION_ERROR',
        400
      );
    }

    if (typeof password !== 'string' || password.length < 8) {
      return errorResponse(res, 'Password must be at least 8 characters long.', 'VALIDATION_ERROR', 400);
    }

    const user = await bootstrapSuperAdmin({ name, email, password, setupKey });
    const token = generateToken(user);

    res.cookie('fids_token', token, {
      ...getAuthCookieOptions(),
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
    if (
      err?.name === 'MongoNetworkError' ||
      err?.name === 'MongoServerSelectionError' ||
      err?.name === 'MongoNotConnectedError' ||
      String(err?.message || '').includes('buffering timed out')
    ) {
      const classified = classifyDbError(err);
      res.setHeader('Retry-After', '5');
      return errorResponse(res, classified.message, classified.category || 'DATABASE_UNAVAILABLE', 503);
    }
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return errorResponse(res, 'Valid email and password are required.', 'VALIDATION_ERROR', 400);
    }

    // Defense-in-depth readiness check in case route is invoked without app-level middleware or mid-request drop
    const dbLive = await verifyDbReady({ activePing: false });
    if (!dbLive) {
      const info = getDbReadinessInfo();
      res.setHeader('Retry-After', '5');
      return errorResponse(
        res,
        info.lastErrorMessage || 'Database connection is still establishing or temporarily unavailable. Please try again in a few moments.',
        info.lastErrorCategory || 'DATABASE_UNAVAILABLE',
        503
      );
    }

    const trimmedInput = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: trimmedInput })
      .select('+passwordHash')
      .populate('roles')
      .populate('assignedBranches', 'name code city isPrimary company')
      .populate('defaultBranch', 'name code city');

    const dbName = mongoose.connection.name || 'unknown';
    const dbHost = mongoose.connection.host || 'unknown';
    const maskedEmail = maskEmail(trimmedInput);

    if (!user) {
      console.warn(`[Auth] Login rejected: User not found for '${maskedEmail}' [DB: ${dbName} @ ${dbHost}]`);
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      console.warn(`[Auth] Login rejected: Password mismatch for user '${maskedEmail}' [ID: ${user._id}, DB: ${dbName} @ ${dbHost}]`);
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    if (user.status !== 'active') {
      console.warn(`[Auth] Login rejected: Account disabled for user '${maskedEmail}' [ID: ${user._id}, DB: ${dbName}]`);
      return errorResponse(res, 'Your account has been disabled. Please contact the administrator.', 'ACCOUNT_DISABLED', 403);
    }

    const isSuperAdmin = (user.roles || []).some((r) => r.key === 'super_admin' && r.status !== 'inactive');
    if (isSuperAdmin && user.email !== CANONICAL_SUPER_ADMIN_EMAIL) {
      console.warn(`[Auth] Login rejected: Non-canonical Super Admin account '${maskedEmail}' blocked [ID: ${user._id}, DB: ${dbName}]`);
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }
    const assignedCompanyIds = resolveAssignedCompanyIds(user);

    // Non-Super Admin accounts with assigned companies must have at least one active company
    let activeAssignedCompanies = [];
    if (!isSuperAdmin && assignedCompanyIds.length > 0) {
      activeAssignedCompanies = await Company.find({
        _id: { $in: assignedCompanyIds },
        status: 'active',
      })
        .select('_id name')
        .lean();
      if (activeAssignedCompanies.length === 0) {
        return errorResponse(
          res,
          'Access denied: Your assigned company is inactive or archived.',
          'COMPANY_INACTIVE',
          403
        );
      }
    }

    // Update last login timestamp without invoking full document save hooks
    const now = new Date();
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
    user.lastLoginAt = now;

    const token = generateToken(user);
    console.log(`[Auth] Login successful: '${maskedEmail}' [ID: ${user._id}, SuperAdmin: ${isSuperAdmin}, DB: ${dbName} @ ${dbHost}]`);

    res.cookie('fids_token', token, {
      ...getAuthCookieOptions(),
      maxAge: 24 * 60 * 60 * 1000,
    });

    const systemSettings = await getOrCreateGlobalSettings();
    const activeAssignedIdStrings = activeAssignedCompanies.map((c) => c._id.toString());
    const requestedCompId = getRequestedCompanyId(req);
    const activeCompanyId =
      requestedCompId && (isSuperAdmin || activeAssignedIdStrings.includes(requestedCompId))
        ? requestedCompId
        : activeAssignedIdStrings[0] || assignedCompanyIds[0] || null;
    const activeCompany = activeCompanyId
      ? await Company.findById(activeCompanyId).select('name enabledModules permissionCeilings').lean()
      : null;

    const requestedRoleContext = getRequestedRoleContext(req);
    const authContext = aggregateUserAuthorization({
      user,
      company: activeCompany,
      systemSettings,
      activeRoleContext: requestedRoleContext,
    });
    const permissions = authContext.effectivePermissions;
    const isCompanyAdmin = isUserDocCompanyAdmin(user, permissions);
    const isBreederSupervisor = isUserDocBreederSupervisor(user);
    const breederActiveRole = resolveBreederApplicationRole(user, permissions);
    const accountingActiveRole = resolveAccountingApplicationRole(user);
    const availableRoleContexts = buildAvailableRoleContexts({
      user,
      company: activeCompany,
      systemSettings,
    });
    const canAccessAllBranches = authContext.canAccessAllBranches;
    const moduleAccess = buildNavigationModuleAccess({
      isSuperAdmin: authContext.isSuperAdmin,
      isBreederSupervisor,
      activeRoleContext: authContext.activeRoleContext,
      userPermissions: permissions,
      company: activeCompany,
      systemSettings,
    });

    return successResponse(res, {
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        employeeCode: user.employeeCode || '',
        department: user.department || '',
        dataAccessScope: authContext.dataAccessScope,
        status: user.status,
        isSuperAdmin: authContext.isSuperAdmin,
        isCompanyAdmin,
        isBreederSupervisor,
        activeRoleContext: authContext.activeRoleContext,
        availableRoleContexts,
        breederActiveRole,
        accountingActiveRole,
        roles: user.roles,
        permissions,
        assignedCompanies: user.assignedCompanies || [],
        assignedBranches: user.assignedBranches || [],
        defaultBranch: user.defaultBranch || null,
        allBranchesAccess: Boolean(user.allBranchesAccess),
        canAccessAllBranches: Boolean(canAccessAllBranches),
        mustChangePassword: Boolean(user.mustChangePassword),
        moduleAccess,
        lastLoginAt: user.lastLoginAt,
      },
      systemSettings: serializePublicSettings(systemSettings),
    });
  } catch (err) {
    if (
      err?.name === 'MongoNetworkError' ||
      err?.name === 'MongoServerSelectionError' ||
      err?.name === 'MongoNotConnectedError' ||
      String(err?.message || '').includes('buffering timed out')
    ) {
      const classified = classifyDbError(err);
      res.setHeader('Retry-After', '5');
      return errorResponse(res, classified.message, classified.category || 'DATABASE_UNAVAILABLE', 503);
    }
    next(err);
  }
}

export async function logout(req, res) {
  res.clearCookie('fids_token', getAuthCookieOptions());
  return successResponse(res, { message: 'Logged out successfully.' });
}

export async function getCurrentUser(req, res, next) {
  try {
    const systemSettings = await getOrCreateGlobalSettings();
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const requestedCompanyId = getRequestedCompanyId(req);
    const activeCompanyId =
      requestedCompanyId && (req.isSuperAdmin || assignedCompanyIds.includes(requestedCompanyId))
        ? requestedCompanyId
        : assignedCompanyIds[0] || null;
    const activeCompany = activeCompanyId
      ? await Company.findById(activeCompanyId).select('name enabledModules permissionCeilings').lean()
      : null;

    const permissions = enforceEffectivePermissionsCeiling({
      permissions: req.userPermissions || [],
      isSuperAdmin: req.isSuperAdmin,
      company: activeCompany,
      systemSettings,
    });
    const isCompanyAdmin = isUserDocCompanyAdmin(req.user, permissions);
    const isBreederSupervisor = isUserDocBreederSupervisor(req.user);
    const breederActiveRole = resolveBreederApplicationRole(req.user, permissions);
    const accountingActiveRole = resolveAccountingApplicationRole(req.user);
    const availableRoleContexts = buildAvailableRoleContexts({
      user: req.user,
      company: activeCompany,
      systemSettings,
    });
    const moduleAccess = buildNavigationModuleAccess({
      isSuperAdmin: req.isSuperAdmin,
      isBreederSupervisor,
      activeRoleContext: req.activeRoleContext,
      userPermissions: permissions,
      company: activeCompany,
      systemSettings,
    });

    return successResponse(res, {
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        employeeCode: req.user.employeeCode || '',
        department: req.user.department || '',
        dataAccessScope: req.dataAccessScope || 'own_branch',
        status: req.user.status,
        isSuperAdmin: req.isSuperAdmin,
        isCompanyAdmin,
        isBreederSupervisor,
        activeRoleContext: req.activeRoleContext || 'erp',
        availableRoleContexts,
        breederActiveRole,
        accountingActiveRole,
        roles: req.user.roles,
        permissions,
        assignedCompanies: req.user.assignedCompanies || [],
        assignedBranches: req.user.assignedBranches || [],
        defaultBranch: req.user.defaultBranch || null,
        allBranchesAccess: Boolean(req.user.allBranchesAccess),
        canAccessAllBranches: Boolean(req.canAccessAllBranches),
        mustChangePassword: Boolean(req.user.mustChangePassword),
        moduleAccess,
        lastLoginAt: req.user.lastLoginAt,
      },
      systemSettings: serializePublicSettings(systemSettings),
    });
  } catch (err) {
    if (
      err?.name === 'MongoNetworkError' ||
      err?.name === 'MongoServerSelectionError' ||
      err?.name === 'MongoNotConnectedError' ||
      String(err?.message || '').includes('buffering timed out')
    ) {
      const classified = classifyDbError(err);
      res.setHeader('Retry-After', '5');
      return errorResponse(res, classified.message, classified.category || 'DATABASE_UNAVAILABLE', 503);
    }
    next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const settings = await getOrCreateGlobalSettings();
    const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;

    if (!currentPassword || !newPassword) {
      return errorResponse(res, 'Current password and new password are required.', 'VALIDATION_ERROR', 400);
    }
    if (typeof newPassword !== 'string' || newPassword.length < minPwdLen) {
      return errorResponse(
        res,
        `New password must be at least ${minPwdLen} characters long.`,
        'VALIDATION_ERROR',
        400
      );
    }

    const user = await User.findById(req.user._id)
      .select('+passwordHash')
      .populate('roles')
      .populate('assignedBranches', 'name code city isPrimary company')
      .populate('defaultBranch', 'name code city');

    if (!user) {
      return errorResponse(res, 'User account not found.', 'NOT_FOUND', 404);
    }

    const matchesCurrent = await user.comparePassword(currentPassword);
    if (!matchesCurrent) {
      return errorResponse(res, 'Current password is incorrect.', 'INVALID_CREDENTIALS', 401);
    }

    const sameAsCurrent = await user.comparePassword(newPassword);
    if (sameAsCurrent) {
      return errorResponse(
        res,
        'New password must be different from your temporary or current password.',
        'VALIDATION_ERROR',
        400
      );
    }

    user.passwordHash = newPassword;
    user.mustChangePassword = false;
    user.passwordChangedAt = new Date();
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();

    await AuditLog.create({
      action: 'USER_PASSWORD_RESET',
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      company: resolveAssignedCompanyIds(user)[0] || null,
      performedBy: user._id,
      reason: 'User completed password change',
      ipAddress: getClientIp(req),
      details: { selfService: true },
    });

    const newToken = generateToken(user);
    res.cookie('fids_token', newToken, {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    return successResponse(res, {
      token: newToken,
      mustChangePassword: false,
      message: 'Password updated successfully.',
    });
  } catch (err) {
    if (
      err?.name === 'MongoNetworkError' ||
      err?.name === 'MongoServerSelectionError' ||
      err?.name === 'MongoNotConnectedError' ||
      String(err?.message || '').includes('buffering timed out')
    ) {
      const classified = classifyDbError(err);
      res.setHeader('Retry-After', '5');
      return errorResponse(res, classified.message, classified.category || 'DATABASE_UNAVAILABLE', 503);
    }
    next(err);
  }
}

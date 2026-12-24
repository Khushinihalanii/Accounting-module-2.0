import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import '../models/Role.js';
import '../models/Branch.js';
import AuditLog from '../models/AuditLog.js';
import { generateToken, verifyToken } from '../utils/token.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { verifyDbReady, classifyDbError, getDbReadinessInfo } from '../config/db.js';
import {
  bootstrapSuperAdmin,
  hasSuperAdmin,
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
} from '../services/bootstrapService.js';
import { env, isTestOnlyWebSuperAdminSetupEnabled } from '../config/env.js';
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

const DUMMY_BCRYPT_HASH = '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
const MAX_FAILED_LOGIN_ATTEMPTS = 10;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

async function recordAuthAudit(req, { action, targetId = null, targetName = '', company = null, performedBy = null, reason = '', details = {} }) {
  try {
    await AuditLog.create({
      action,
      targetType: 'Auth',
      targetId,
      targetName,
      company,
      performedBy,
      reason: String(reason || '').slice(0, 500),
      ipAddress: getClientIp(req),
      userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
      details,
    });
  } catch (err) {
    console.warn(`[AuditLog Warning] Failed to record ${action}:`, err.message);
  }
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
  // Constant answer: never reveals publicly whether a Super Admin exists. The route is kept so
  // browser tabs still running the previous frontend are not signed out during a deployment.
  if (!isTestOnlyWebSuperAdminSetupEnabled()) {
    return successResponse(res, { isSetupComplete: true });
  }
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
  // Super Admin provisioning is server-side only (npm run setup:admin)
  if (!isTestOnlyWebSuperAdminSetupEnabled()) {
    return errorResponse(res, 'Resource not found.', 'NOT_FOUND', 404);
  }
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

    if (typeof password !== 'string' || !password.trim() || password.length < 8) {
      return errorResponse(res, 'Password must be at least 8 characters long.', 'VALIDATION_ERROR', 400);
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return errorResponse(res, 'Password cannot exceed 72 bytes.', 'VALIDATION_ERROR', 400);
    }

    const user = await bootstrapSuperAdmin({ name, email, password, setupKey });
    await user.populate('roles');
    const token = generateToken(user);

    await recordAuthAudit(req, {
      action: 'SETUP_SUPER_ADMIN',
      targetId: user._id,
      targetName: user.email,
      performedBy: user._id,
      reason: 'Initial canonical Super Admin setup',
    });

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
      // Equalize bcrypt verification timing when user does not exist
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      console.warn(`[Auth] Login rejected: User not found for '${maskedEmail}' [DB: ${dbName} @ ${dbHost}]`);
      await recordAuthAudit(req, {
        action: 'LOGIN_FAILED',
        targetName: maskedEmail,
        reason: 'User not found',
      });
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    if (user.lockoutUntil && new Date(user.lockoutUntil) > new Date()) {
      const waitMins = Math.max(1, Math.ceil((new Date(user.lockoutUntil).getTime() - Date.now()) / 60000));
      await recordAuthAudit(req, {
        action: 'LOGIN_FAILED',
        targetId: user._id,
        targetName: maskedEmail,
        performedBy: user._id,
        reason: 'Account temporarily locked due to repeated failed attempts',
      });
      return errorResponse(
        res,
        `Account temporarily locked due to multiple failed login attempts. Try again in ${waitMins} minute(s).`,
        'ACCOUNT_LOCKED',
        429
      );
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      const nextFailures = Number(user.failedLoginAttempts || 0) + 1;
      const shouldLock = nextFailures >= MAX_FAILED_LOGIN_ATTEMPTS;
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            failedLoginAttempts: shouldLock ? 0 : nextFailures,
            ...(shouldLock ? { lockoutUntil: new Date(Date.now() + LOGIN_LOCKOUT_MS) } : {}),
          },
        }
      );
      console.warn(`[Auth] Login rejected: Password mismatch for user '${maskedEmail}' [ID: ${user._id}, DB: ${dbName} @ ${dbHost}]`);
      await recordAuthAudit(req, {
        action: 'LOGIN_FAILED',
        targetId: user._id,
        targetName: maskedEmail,
        performedBy: user._id,
        reason: shouldLock ? 'Password mismatch (account locked)' : 'Password mismatch',
      });
      return errorResponse(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    if (user.status !== 'active') {
      console.warn(`[Auth] Login rejected: Account disabled for user '${maskedEmail}' [ID: ${user._id}, DB: ${dbName}]`);
      await recordAuthAudit(req, {
        action: 'LOGIN_FAILED',
        targetId: user._id,
        targetName: maskedEmail,
        performedBy: user._id,
        reason: 'Account disabled',
      });
      return errorResponse(res, 'Your account has been disabled. Please contact the administrator.', 'ACCOUNT_DISABLED', 403);
    }

    const isSuperAdmin = (user.roles || []).some((r) => r.key === 'super_admin' && r.status !== 'inactive');
    if (isSuperAdmin && user.email !== CANONICAL_SUPER_ADMIN_EMAIL) {
      console.warn(`[Auth] Login rejected: Non-canonical Super Admin account '${maskedEmail}' blocked [ID: ${user._id}, DB: ${dbName}]`);
      await recordAuthAudit(req, {
        action: 'LOGIN_FAILED',
        targetId: user._id,
        targetName: maskedEmail,
        performedBy: user._id,
        reason: 'Non-canonical Super Admin account blocked',
      });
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

    // Reset failed login counter & update last login timestamp atomically
    const now = new Date();
    await User.updateOne(
      { _id: user._id },
      { $set: { lastLoginAt: now, failedLoginAttempts: 0, lockoutUntil: null } }
    );
    user.lastLoginAt = now;

    const token = generateToken(user);
    console.log(`[Auth] Login successful: '${maskedEmail}' [ID: ${user._id}, SuperAdmin: ${isSuperAdmin}, DB: ${dbName} @ ${dbHost}]`);
    await recordAuthAudit(req, {
      action: 'LOGIN_SUCCESS',
      targetId: user._id,
      targetName: maskedEmail,
      company: activeAssignedCompanies[0]?._id || assignedCompanyIds[0] || null,
      performedBy: user._id,
      details: { isSuperAdmin },
    });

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
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string') {
      const bearerMatch = authHeader.trim().match(/^Bearer\s+(\S+)$/i);
      if (bearerMatch) token = bearerMatch[1];
    } else if (req.cookies && req.cookies.fids_token) {
      token = req.cookies.fids_token;
    }

    if (token) {
      try {
        const decoded = verifyToken(token);
        if (decoded?.id && mongoose.Types.ObjectId.isValid(decoded.id)) {
          await User.updateOne(
            { _id: decoded.id },
            { $inc: { tokenVersion: 1 } }
          );
          await recordAuthAudit(req, {
            action: 'LOGOUT',
            targetId: decoded.id,
            targetName: maskEmail(decoded.email || ''),
            performedBy: decoded.id,
            reason: 'User signed out and token invalidated',
          });
        }
      } catch {
        // Ignore invalid/expired token on logout while still clearing client cookie
      }
    }
  } finally {
    res.clearCookie('fids_token', getAuthCookieOptions());
  }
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

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return errorResponse(res, 'Current password and new password are required.', 'VALIDATION_ERROR', 400);
    }
    if (!newPassword.trim() || newPassword.length < minPwdLen) {
      return errorResponse(
        res,
        `New password must be at least ${minPwdLen} characters long.`,
        'VALIDATION_ERROR',
        400
      );
    }
    if (Buffer.byteLength(newPassword, 'utf8') > 72) {
      return errorResponse(res, 'New password cannot exceed 72 bytes.', 'VALIDATION_ERROR', 400);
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
      await recordAuthAudit(req, {
        action: 'PASSWORD_CHANGE_FAILED',
        targetId: user._id,
        targetName: maskEmail(user.email),
        company: resolveAssignedCompanyIds(user)[0] || null,
        performedBy: user._id,
        reason: 'Incorrect current password provided',
      });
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
      ...getAuthCookieOptions(),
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

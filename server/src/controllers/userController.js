import mongoose from 'mongoose';
import User from '../models/User.js';
import Role, { SYSTEM_PERMISSIONS } from '../models/Role.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import AuditLog from '../models/AuditLog.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import { expandEffectivePermissions } from '../config/modulesRegistry.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
  hasSuperAdmin,
} from '../services/bootstrapService.js';
import {
  resolveAssignedCompanyIds,
  isUserDocSuperAdmin,
  isRoleDocCompanyAdmin,
  validateAndFilterPermissionsForActor,
  enforceEffectivePermissionsCeiling,
  aggregateUserAuthorization,
  getClientIp,
} from '../utils/tenantScope.js';
import { findDuplicateCompanyAdminConflict } from '../utils/rbacHelpers.js';

function escapeRegex(str) {
  return str.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}

function validatePermissionOverridesInput(overrides) {
  if (!Array.isArray(overrides)) {
    return { valid: false, message: 'permissionOverrides must be an array of permission keys.' };
  }
  const validSet = new Set(SYSTEM_PERMISSIONS);
  const cleaned = [];
  for (const item of overrides) {
    if (typeof item !== 'string') {
      return { valid: false, message: 'All permissionOverrides entries must be strings.' };
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    const base = trimmed.startsWith('-') ? trimmed.slice(1) : trimmed;
    if (!validSet.has(base)) {
      return { valid: false, message: `Invalid permission override key: "${base}".` };
    }
    cleaned.push(trimmed);
  }
  return { valid: true, cleaned: Array.from(new Set(cleaned)) };
}

function scopeUserRelationsForActor(userDoc, isSuperAdmin, assignedCompanyIds) {
  if (isSuperAdmin || !userDoc) return userDoc;
  const obj = typeof userDoc.toObject === 'function' ? userDoc.toObject() : { ...userDoc };
  const allowedSet = new Set(assignedCompanyIds);
  if (Array.isArray(obj.assignedCompanies)) {
    obj.assignedCompanies = obj.assignedCompanies.filter((c) => {
      const cId = c && typeof c === 'object' ? String(c._id || c) : String(c);
      return allowedSet.has(cId);
    });
  }
  if (Array.isArray(obj.assignedBranches)) {
    obj.assignedBranches = obj.assignedBranches.filter((b) => {
      if (!b || typeof b !== 'object' || !b.company) return true;
      const bComp = typeof b.company === 'object' ? String(b.company._id || b.company) : String(b.company);
      return allowedSet.has(bComp);
    });
  }
  return obj;
}

export async function listUsers(req, res, next) {
  try {
    const { search, status, companyId, page = 1, limit = 50 } = req.query;
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    const query = {};
    const andConditions = [];

    if (status && ['active', 'disabled'].includes(status)) {
      andConditions.push({ status });
    }

    if (search && search.trim()) {
      const reg = new RegExp(escapeRegex(search.trim()), 'i');
      andConditions.push({
        $or: [{ name: reg }, { email: reg }, { employeeCode: reg }, { department: reg }],
      });
    }

    if (req.isSuperAdmin) {
      if (companyId && companyId !== 'all' && mongoose.Types.ObjectId.isValid(companyId)) {
        andConditions.push({ assignedCompanies: companyId });
      }
    } else {
      if (assignedCompanyIds.length === 0) {
        return successResponse(res, {
          users: [],
          pagination: { page: 1, limit: parseInt(limit, 10) || 50, total: 0, pages: 0 },
        });
      }

      if (companyId && companyId !== 'all' && !assignedCompanyIds.includes(String(companyId))) {
        return errorResponse(
          res,
          'Cross-company access denied: You cannot list users from an unassigned company.',
          'FORBIDDEN',
          403
        );
      }

      const targetCompanyIds =
        companyId && companyId !== 'all' ? [String(companyId)] : assignedCompanyIds;

      andConditions.push({ assignedCompanies: { $in: targetCompanyIds } });

      // Strictly hide Super Admin users from Company Admins & staff
      const superAdminRole = await Role.findOne({ key: 'super_admin' }).select('_id').lean();
      if (superAdminRole) {
        andConditions.push({ roles: { $ne: superAdminRole._id } });
      }
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [users, total] = await Promise.all([
      User.find(query)
        .populate('roles')
        .populate('assignedCompanies', 'name mailingName')
        .populate('assignedBranches', 'name code city company')
        .populate('defaultBranch', 'name code city')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      User.countDocuments(query),
    ]);

    const scopedUsers = req.isSuperAdmin
      ? users
      : users.map((u) => scopeUserRelationsForActor(u, false, assignedCompanyIds));

    return successResponse(res, {
      users: scopedUsers,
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

export async function createUser(req, res, next) {
  try {
    const {
      name,
      email,
      password,
      employeeCode = '',
      department = '',
      dataAccessScope = 'role_default',
      roles,
      assignedCompanies,
      assignedBranches,
      defaultBranch,
      allBranchesAccess,
      permissionOverrides,
      reason = '',
      status = 'active',
    } = req.body;

    if (!name || !email || !password) {
      return errorResponse(res, 'Name, email, and password are required.', 'VALIDATION_ERROR', 400);
    }

    const settings = await getOrCreateGlobalSettings();
    const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;

    if (password.length < minPwdLen) {
      return errorResponse(
        res,
        `Password must be at least ${minPwdLen} characters long.`,
        'VALIDATION_ERROR',
        400
      );
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin && settings?.security?.allowCompanyAdminCreateUsers === false) {
      return errorResponse(
        res,
        'User creation by Company Administrators is currently disabled in System Settings.',
        'FORBIDDEN',
        403
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return errorResponse(res, 'A user with this email address already exists.', 'DUPLICATE_RECORD', 409);
    }

    // Resolve and validate assignedCompanies
    let resolvedCompanies = Array.isArray(assignedCompanies)
      ? assignedCompanies.map((c) => (typeof c === 'object' && c !== null ? (c._id || c).toString() : String(c))).filter(Boolean)
      : [];

    if (!req.isSuperAdmin) {
      if (resolvedCompanies.length === 0) {
        const headerComp = req.headers?.['x-company-id'];
        if (headerComp && assignedCompanyIds.includes(String(headerComp))) {
          resolvedCompanies = [String(headerComp)];
        } else if (assignedCompanyIds.length > 0) {
          resolvedCompanies = [assignedCompanyIds[0]];
        }
      }

      if (resolvedCompanies.length === 0) {
        return errorResponse(
          res,
          'Company assignment is required when creating a company user.',
          'VALIDATION_ERROR',
          400
        );
      }

      const unauthorizedCompanies = resolvedCompanies.filter((cid) => !assignedCompanyIds.includes(cid));
      if (unauthorizedCompanies.length > 0) {
        return errorResponse(
          res,
          'Cross-company access denied: You can only create users within your assigned company.',
          'FORBIDDEN',
          403
        );
      }
    }

    if (resolvedCompanies.length > 0) {
      const validCompanies = await Company.find({ _id: { $in: resolvedCompanies } });
      if (validCompanies.length !== resolvedCompanies.length) {
        return errorResponse(res, 'One or more assigned companies do not exist.', 'VALIDATION_ERROR', 400);
      }

      if (!req.isSuperAdmin) {
        const maxUsers = settings?.security?.maxUsersPerCompany || 500;
        for (const compId of resolvedCompanies) {
          const currentCount = await User.countDocuments({ assignedCompanies: compId });
          if (currentCount >= maxUsers) {
            return errorResponse(
              res,
              `User account limit (${maxUsers}) reached for this company.`,
              'LIMIT_EXCEEDED',
              400
            );
          }
        }
      }
    }

    // Validate roles (hierarchy, company isolation, escalation)
    const primaryCompanyDoc =
      resolvedCompanies.length > 0
        ? await Company.findById(resolvedCompanies[0]).select('name enabledModules permissionCeilings').lean()
        : null;

    if (Array.isArray(roles) && roles.length > 0) {
      const roleDocs = await Role.find({ _id: { $in: roles } });
      if (roleDocs.length !== roles.length) {
        return errorResponse(res, 'One or more selected roles do not exist.', 'VALIDATION_ERROR', 400);
      }

      const hasSuperAdminRole = roleDocs.some((r) => r.key === 'super_admin');
      if (hasSuperAdminRole && !req.isSuperAdmin) {
        return errorResponse(
          res,
          'Unauthorized privilege escalation: Only a Super Admin can assign the Super Admin role.',
          'FORBIDDEN',
          403
        );
      }
      if (hasSuperAdminRole) {
        const superExists = await hasSuperAdmin();
        if (superExists || normalizedEmail !== CANONICAL_SUPER_ADMIN_EMAIL) {
          return errorResponse(
            res,
            `Only one canonical Super Admin account (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) is permitted in the ERP.`,
            'SINGLE_SUPER_ADMIN_ENFORCED',
            400
          );
        }
      }

      if (req.isSuperAdmin) {
        for (const r of roleDocs) {
          if (r.company && !resolvedCompanies.includes(r.company.toString())) {
            return errorResponse(
              res,
              `Cross-company role denied: Role "${r.name}" belongs to a different company.`,
              'FORBIDDEN',
              403
            );
          }
          if (r.key !== 'super_admin' && !isRoleDocCompanyAdmin(r)) {
            return errorResponse(
              res,
              `Super Admin can only provision platform users (Super Admin) or initial Company Admins. Role "${r.name}" is managed inside the company by its Company Admin.`,
              'FORBIDDEN',
              403
            );
          }
        }
        const assigningCompAdmin = roleDocs.some((r) => isRoleDocCompanyAdmin(r));
        if (assigningCompAdmin && resolvedCompanies.length === 0) {
          return errorResponse(
            res,
            'Company Admin role requires assigning the user to the corresponding company.',
            'VALIDATION_ERROR',
            400
          );
        }
      }

      const duplicateAdminError = await findDuplicateCompanyAdminConflict({
        roleDocs,
        resolvedCompanies,
      });
      if (duplicateAdminError) {
        return errorResponse(res, duplicateAdminError, 'DUPLICATE_COMPANY_ADMIN', 409);
      }

      if (!req.isSuperAdmin) {
        for (const r of roleDocs) {
          if (!r.company) {
            return errorResponse(
              res,
              `Unauthorized role assignment: Global role "${r.name}" cannot be assigned by Company Admin.`,
              'FORBIDDEN',
              403
            );
          }
          if (!resolvedCompanies.includes(r.company.toString())) {
            return errorResponse(
              res,
              `Cross-company role denied: Role "${r.name}" belongs to another company.`,
              'FORBIDDEN',
              403
            );
          }
          if (!req.isSuperAdmin && isRoleDocCompanyAdmin(r)) {
            return errorResponse(
              res,
              `Privilege escalation denied: Only Super Admin can assign the fixed Company Admin role "${r.name}".`,
              'FORBIDDEN',
              403
            );
          }
          // Ensure Company Admin doesn't elevate permissions via a role they aren't allowed to grant
          if (!r.isSystem) {
            const check = validateAndFilterPermissionsForActor({
              permissions: r.permissions || [],
              isSuperAdmin: false,
              userPermissions: req.userPermissions,
              company: primaryCompanyDoc,
              systemSettings: settings,
            });
            if (!check.valid) {
              return errorResponse(
                res,
                `Privilege escalation denied for role "${r.name}": ${check.message}`,
                'FORBIDDEN',
                403
              );
            }
          }
        }
      }
    }

    let sanitizedOverrides = [];
    if (permissionOverrides !== undefined) {
      const ovValidation = validatePermissionOverridesInput(permissionOverrides);
      if (!ovValidation.valid) {
        return errorResponse(res, ovValidation.message, 'VALIDATION_ERROR', 400);
      }
      sanitizedOverrides = ovValidation.cleaned;
    }

    // Privilege escalation check on custom permission overrides
    if (sanitizedOverrides.length > 0 && !req.isSuperAdmin) {
      const positiveOverrides = sanitizedOverrides.filter((p) => !p.startsWith('-'));
      const check = validateAndFilterPermissionsForActor({
        permissions: positiveOverrides,
        isSuperAdmin: false,
        userPermissions: req.userPermissions,
        company: primaryCompanyDoc,
        systemSettings: settings,
      });
      if (!check.valid) {
        return errorResponse(res, check.message, check.code || 'FORBIDDEN', 403);
      }
    }

    // Validate assigned branches belong to assignedCompanies
    if (Array.isArray(assignedBranches) && assignedBranches.length > 0) {
      const validBranches = await Branch.find({ _id: { $in: assignedBranches } }).lean();
      if (validBranches.length !== assignedBranches.length) {
        return errorResponse(res, 'One or more assigned branches do not exist.', 'VALIDATION_ERROR', 400);
      }
      if (resolvedCompanies.length > 0) {
        const invalidBranchCompany = validBranches.some(
          (b) => !resolvedCompanies.includes(b.company.toString())
        );
        if (invalidBranchCompany) {
          return errorResponse(
            res,
            'Cross-company branch denied: Selected branches must belong to the user assigned company.',
            'FORBIDDEN',
            403
          );
        }
      }
    }

    if (defaultBranch) {
      const validDefault = await Branch.findById(defaultBranch).lean();
      if (!validDefault) {
        return errorResponse(res, 'Specified default branch does not exist.', 'VALIDATION_ERROR', 400);
      }
      if (resolvedCompanies.length > 0 && !resolvedCompanies.includes(validDefault.company.toString())) {
        return errorResponse(res, 'Default branch must belong to the user assigned company.', 'FORBIDDEN', 403);
      }
    }

    if ((allBranchesAccess === true || dataAccessScope === 'all_branches') && !req.isSuperAdmin && !req.canAccessAllBranches) {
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
      employeeCode: employeeCode ? String(employeeCode).trim() : '',
      department: department ? String(department).trim() : '',
      dataAccessScope: dataAccessScope || 'role_default',
      roles: roles || [],
      assignedCompanies: resolvedCompanies,
      assignedBranches: assignedBranches || [],
      defaultBranch: defaultBranch || null,
      allBranchesAccess: Boolean(allBranchesAccess),
      permissionOverrides: sanitizedOverrides,
      status: ['active', 'disabled'].includes(status) ? status : 'active',
    });

    await user.save();

    await AuditLog.create({
      action: 'USER_CREATED',
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      company: resolvedCompanies[0] || null,
      performedBy: req.user._id,
      oldValues: null,
      newValues: {
        email: user.email,
        employeeCode: user.employeeCode,
        department: user.department,
        roles: user.roles,
        allBranchesAccess: user.allBranchesAccess,
      },
      reason: String(reason || '').trim(),
      ipAddress: getClientIp(req),
      details: { email: user.email, companiesCount: resolvedCompanies.length },
    });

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
      .populate('assignedCompanies', 'name mailingName enabledModules permissionCeilings')
      .populate('assignedBranches', 'name code city company')
      .populate('defaultBranch', 'name code city');

    if (!user) {
      return errorResponse(res, 'User not found.', 'NOT_FOUND', 404);
    }

    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const targetIsSuper = isUserDocSuperAdmin(user);

    if (!req.isSuperAdmin) {
      if (targetIsSuper) {
        return errorResponse(res, 'Access denied: Cannot inspect Super Admin accounts.', 'FORBIDDEN', 403);
      }
      const targetCompanies = resolveAssignedCompanyIds(user);
      if (!targetCompanies.some((c) => assignedCompanyIds.includes(c))) {
        return errorResponse(res, 'Cross-company user access denied.', 'FORBIDDEN', 403);
      }
    }

    const settings = await getOrCreateGlobalSettings();
    const scopedCompany = req.isSuperAdmin
      ? user.assignedCompanies?.[0] || null
      : user.assignedCompanies?.find((c) => assignedCompanyIds.includes(String(c._id || c))) || null;

    const authCtx = aggregateUserAuthorization({
      user,
      company: scopedCompany,
      systemSettings: settings,
    });

    const userDoc = scopeUserRelationsForActor(user, req.isSuperAdmin, assignedCompanyIds);
    userDoc.effectivePermissions = authCtx.effectivePermissions;
    userDoc.effectiveDataScope = authCtx.dataAccessScope;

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
      employeeCode,
      department,
      dataAccessScope,
      roles,
      assignedCompanies,
      assignedBranches,
      defaultBranch,
      allBranchesAccess,
      permissionOverrides,
      password,
      reason = '',
      status,
    } = req.body;

    const user = await User.findById(id).populate('roles');
    if (!user) {
      return errorResponse(res, 'User not found.', 'NOT_FOUND', 404);
    }

    const oldUserSnapshot = {
      name: user.name,
      employeeCode: user.employeeCode || '',
      department: user.department || '',
      dataAccessScope: user.dataAccessScope || 'role_default',
      status: user.status,
      roles: (user.roles || []).map((r) => (r._id || r).toString()),
      assignedBranches: (user.assignedBranches || []).map((b) => b.toString()),
      allBranchesAccess: Boolean(user.allBranchesAccess),
      permissionOverrides: [...(user.permissionOverrides || [])],
    };

    const isTargetSuperAdmin = isUserDocSuperAdmin(user);
    if (
      isTargetSuperAdmin &&
      req.body?.email !== undefined &&
      String(req.body.email).trim().toLowerCase() !== CANONICAL_SUPER_ADMIN_EMAIL
    ) {
      return errorResponse(
        res,
        `Canonical Super Admin login email (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) cannot be modified.`,
        'CANONICAL_EMAIL_LOCKED',
        400
      );
    }
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const existingTargetCompanies = resolveAssignedCompanyIds(user);

    const isTargetCompanyAdmin = (user.roles || []).some(isRoleDocCompanyAdmin);

    if (!req.isSuperAdmin) {
      if (isTargetSuperAdmin) {
        return errorResponse(
          res,
          'Forbidden: Only a Super Admin can modify a Super Admin user.',
          'FORBIDDEN',
          403
        );
      }
      if (isTargetCompanyAdmin && String(user._id) !== String(req.user._id)) {
        return errorResponse(
          res,
          'Forbidden: Only a Super Admin can modify another Company Admin account.',
          'FORBIDDEN',
          403
        );
      }
      if (
        existingTargetCompanies.length === 0 ||
        !existingTargetCompanies.every((c) => assignedCompanyIds.includes(c))
      ) {
        return errorResponse(
          res,
          'Cross-company access denied: User belongs to one or more companies outside your authority.',
          'FORBIDDEN',
          403
        );
      }
    }

    const settings = await getOrCreateGlobalSettings();
    const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;

    let resolvedCompanies = existingTargetCompanies;
    if (assignedCompanies !== undefined) {
      const nextCompanies = Array.isArray(assignedCompanies)
        ? assignedCompanies.map((c) => (typeof c === 'object' && c !== null ? (c._id || c).toString() : String(c))).filter(Boolean)
        : [];

      if (!req.isSuperAdmin) {
        if (nextCompanies.length === 0) {
          return errorResponse(res, 'User must remain assigned to at least one company.', 'VALIDATION_ERROR', 400);
        }
        const unauthorizedCompanies = nextCompanies.filter((cid) => !assignedCompanyIds.includes(cid));
        if (unauthorizedCompanies.length > 0) {
          return errorResponse(
            res,
            'Cross-company access denied: Cannot assign user to a company outside your authority.',
            'FORBIDDEN',
            403
          );
        }
      }
      if (nextCompanies.length > 0) {
        const validCompanies = await Company.find({ _id: { $in: nextCompanies } });
        if (validCompanies.length !== nextCompanies.length) {
          return errorResponse(res, 'One or more assigned companies do not exist.', 'VALIDATION_ERROR', 400);
        }
      }
      resolvedCompanies = nextCompanies;
      user.assignedCompanies = resolvedCompanies;
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;

      if (assignedBranches === undefined && Array.isArray(user.assignedBranches) && user.assignedBranches.length > 0) {
        const remainingBranches = await Branch.find({
          _id: { $in: user.assignedBranches },
          company: { $in: resolvedCompanies },
        })
          .select('_id')
          .lean();
        user.assignedBranches = remainingBranches.map((b) => b._id);
      }
      if (defaultBranch === undefined && user.defaultBranch) {
        const validDefaultStay = await Branch.exists({
          _id: user.defaultBranch,
          company: { $in: resolvedCompanies },
        });
        if (!validDefaultStay) {
          user.defaultBranch = null;
        }
      }
    }

    const primaryCompanyDoc =
      resolvedCompanies.length > 0
        ? await Company.findById(resolvedCompanies[0]).select('name enabledModules permissionCeilings').lean()
        : null;

    if (roles !== undefined) {
      const roleDocs = await Role.find({ _id: { $in: roles } });
      if (roleDocs.length !== roles.length) {
        return errorResponse(res, 'One or more selected roles do not exist.', 'VALIDATION_ERROR', 400);
      }

      const willBeSuperAdmin = roleDocs.some((r) => r.key === 'super_admin');
      if (willBeSuperAdmin && !req.isSuperAdmin) {
        return errorResponse(res, 'Only a Super Admin can assign the Super Admin role.', 'FORBIDDEN', 403);
      }
      if (willBeSuperAdmin && !isTargetSuperAdmin) {
        const superExists = await hasSuperAdmin();
        if (superExists || user.email !== CANONICAL_SUPER_ADMIN_EMAIL) {
          return errorResponse(
            res,
            `Only one canonical Super Admin account (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) is permitted in the ERP.`,
            'SINGLE_SUPER_ADMIN_ENFORCED',
            400
          );
        }
      }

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

      if (req.isSuperAdmin) {
        for (const r of roleDocs) {
          if (r.company && !resolvedCompanies.includes(r.company.toString())) {
            return errorResponse(
              res,
              `Cross-company role denied: Role "${r.name}" belongs to a different company.`,
              'FORBIDDEN',
              403
            );
          }
          if (r.key !== 'super_admin' && !isRoleDocCompanyAdmin(r)) {
            return errorResponse(
              res,
              `Super Admin can only assign platform Super Admin or per-company Company Admin roles. Operational roles like "${r.name}" are managed by the Company Admin.`,
              'FORBIDDEN',
              403
            );
          }
        }
      } else {
        for (const r of roleDocs) {
          if (!r.company) {
            return errorResponse(
              res,
              `Unauthorized role assignment: Global role "${r.name}" cannot be assigned by Company Admin.`,
              'FORBIDDEN',
              403
            );
          }
          if (!resolvedCompanies.includes(r.company.toString())) {
            return errorResponse(
              res,
              `Cross-company role denied: Role "${r.name}" belongs to another company.`,
              'FORBIDDEN',
              403
            );
          }
          if (!req.isSuperAdmin && isRoleDocCompanyAdmin(r) && !isTargetCompanyAdmin) {
            return errorResponse(
              res,
              `Privilege escalation denied: Only Super Admin can assign the fixed Company Admin role "${r.name}".`,
              'FORBIDDEN',
              403
            );
          }
          if (!r.isSystem) {
            const check = validateAndFilterPermissionsForActor({
              permissions: r.permissions || [],
              isSuperAdmin: false,
              userPermissions: req.userPermissions,
              company: primaryCompanyDoc,
              systemSettings: settings,
            });
            if (!check.valid) {
              return errorResponse(
                res,
                `Privilege escalation denied for role "${r.name}": ${check.message}`,
                'FORBIDDEN',
                403
              );
            }
          }
        }
      }

      const duplicateAdminError = await findDuplicateCompanyAdminConflict({
        roleDocs,
        resolvedCompanies,
        excludeUserId: user._id,
      });
      if (duplicateAdminError) {
        return errorResponse(res, duplicateAdminError, 'DUPLICATE_COMPANY_ADMIN', 409);
      }

      user.roles = roles;
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    }

    if (permissionOverrides !== undefined) {
      const ovValidation = validatePermissionOverridesInput(permissionOverrides);
      if (!ovValidation.valid) {
        return errorResponse(res, ovValidation.message, 'VALIDATION_ERROR', 400);
      }
      const nextOverrides = ovValidation.cleaned;
      if (!req.isSuperAdmin) {
        if (isTargetCompanyAdmin) {
          return errorResponse(
            res,
            'Forbidden: Only Super Admin can alter permission overrides on a Company Admin.',
            'FORBIDDEN',
            403
          );
        }
        const positiveOverrides = nextOverrides.filter((p) => !p.startsWith('-'));
        if (positiveOverrides.length > 0) {
          const check = validateAndFilterPermissionsForActor({
            permissions: positiveOverrides,
            isSuperAdmin: false,
            userPermissions: req.userPermissions,
            company: primaryCompanyDoc,
            systemSettings: settings,
          });
          if (!check.valid) {
            return errorResponse(res, check.message, check.code || 'FORBIDDEN', 403);
          }
        }
      }
      user.permissionOverrides = nextOverrides;
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    }

    if (assignedBranches !== undefined && Array.isArray(assignedBranches) && assignedBranches.length > 0) {
      const validBranches = await Branch.find({ _id: { $in: assignedBranches } }).lean();
      if (validBranches.length !== assignedBranches.length) {
        return errorResponse(res, 'One or more assigned branches do not exist.', 'VALIDATION_ERROR', 400);
      }
      if (resolvedCompanies.length > 0 && validBranches.some((b) => !resolvedCompanies.includes(b.company.toString()))) {
        return errorResponse(
          res,
          'Cross-company branch denied: Assigned branches must belong to the user assigned company.',
          'FORBIDDEN',
          403
        );
      }
    }

    if (defaultBranch !== undefined && defaultBranch !== null && defaultBranch !== '') {
      const validDefault = await Branch.findById(defaultBranch).lean();
      if (!validDefault) {
        return errorResponse(res, 'Specified default branch does not exist.', 'VALIDATION_ERROR', 400);
      }
      if (resolvedCompanies.length > 0 && !resolvedCompanies.includes(validDefault.company.toString())) {
        return errorResponse(res, 'Default branch must belong to the user assigned company.', 'FORBIDDEN', 403);
      }
    }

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

    if (status && ['active', 'disabled'].includes(status)) {
      if (isTargetSuperAdmin && status === 'disabled') {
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
      if (status !== user.status) {
        user.tokenVersion = Number(user.tokenVersion || 0) + 1;
      }
      user.status = status;
    }

    if (name) user.name = name.trim();
    if (employeeCode !== undefined) user.employeeCode = String(employeeCode || '').trim();
    if (department !== undefined) user.department = String(department || '').trim();
    if (dataAccessScope !== undefined) {
      if (dataAccessScope === 'all_branches' && !req.isSuperAdmin && !req.canAccessAllBranches) {
        return errorResponse(
          res,
          'Privilege escalation detected: Cannot grant all-branches data scope without all-branches authority.',
          'FORBIDDEN',
          403
        );
      }
      user.dataAccessScope = dataAccessScope || 'role_default';
    }
    if (assignedBranches !== undefined) user.assignedBranches = assignedBranches;
    if (defaultBranch !== undefined) user.defaultBranch = defaultBranch || null;

    let passwordUpdated = false;
    if (password !== undefined && password !== '') {
      if (typeof password !== 'string' || !password.trim() || password.length < minPwdLen) {
        return errorResponse(
          res,
          `Password must be at least ${minPwdLen} characters long.`,
          'VALIDATION_ERROR',
          400
        );
      }
      if (Buffer.byteLength(password, 'utf8') > 72) {
        return errorResponse(
          res,
          'Password cannot exceed 72 bytes.',
          'VALIDATION_ERROR',
          400
        );
      }
      user.passwordHash = password;
      user.passwordChangedAt = new Date();
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;
      passwordUpdated = true;
      if (req.body.mustChangePassword !== undefined) {
        user.mustChangePassword = Boolean(req.body.mustChangePassword);
      }
    }

    await user.save();

    const newRoleIds = (user.roles || []).map((r) => (r._id || r).toString());
    const addedRoles = newRoleIds.filter((rId) => !oldUserSnapshot.roles.includes(rId));
    const removedRoles = oldUserSnapshot.roles.filter((rId) => !newRoleIds.includes(rId));
    const newBranchIds = (user.assignedBranches || []).map((b) => b.toString());
    const branchesChanged =
      oldUserSnapshot.allBranchesAccess !== Boolean(user.allBranchesAccess) ||
      JSON.stringify([...oldUserSnapshot.assignedBranches].sort()) !== JSON.stringify([...newBranchIds].sort());

    const auditDocs = [
      {
        action: 'USER_UPDATED',
        targetType: 'User',
        targetId: user._id,
        targetName: user.name,
        company: resolvedCompanies[0] || null,
        performedBy: req.user._id,
        oldValues: oldUserSnapshot,
        newValues: {
          name: user.name,
          employeeCode: user.employeeCode,
          department: user.department,
          dataAccessScope: user.dataAccessScope,
          status: user.status,
          roles: newRoleIds,
          assignedBranches: newBranchIds,
          allBranchesAccess: Boolean(user.allBranchesAccess),
        },
        reason: String(reason || '').trim(),
        ipAddress: getClientIp(req),
        details: { status: user.status },
      },
    ];

    if (passwordUpdated) {
      auditDocs.push({
        action: 'USER_PASSWORD_RESET',
        targetType: 'User',
        targetId: user._id,
        targetName: user.name,
        company: resolvedCompanies[0] || null,
        performedBy: req.user._id,
        reason: String(reason || '').trim(),
        ipAddress: getClientIp(req),
        details: { updatedVia: 'USER_UPDATED', resetBy: req.user.email },
      });
    }

    if (addedRoles.length > 0) {
      auditDocs.push({
        action: 'USER_ROLE_ASSIGNED',
        targetType: 'User',
        targetId: user._id,
        targetName: user.name,
        company: resolvedCompanies[0] || null,
        performedBy: req.user._id,
        oldValues: { roles: oldUserSnapshot.roles },
        newValues: { addedRoles, roles: newRoleIds },
        reason: String(reason || '').trim(),
        ipAddress: getClientIp(req),
      });
    }

    if (removedRoles.length > 0) {
      auditDocs.push({
        action: 'USER_ROLE_REMOVED',
        targetType: 'User',
        targetId: user._id,
        targetName: user.name,
        company: resolvedCompanies[0] || null,
        performedBy: req.user._id,
        oldValues: { removedRoles, roles: oldUserSnapshot.roles },
        newValues: { roles: newRoleIds },
        reason: String(reason || '').trim(),
        ipAddress: getClientIp(req),
      });
    }

    if (branchesChanged) {
      auditDocs.push({
        action: 'BRANCH_ACCESS_CHANGED',
        targetType: 'User',
        targetId: user._id,
        targetName: user.name,
        company: resolvedCompanies[0] || null,
        performedBy: req.user._id,
        oldValues: {
          assignedBranches: oldUserSnapshot.assignedBranches,
          allBranchesAccess: oldUserSnapshot.allBranchesAccess,
        },
        newValues: {
          assignedBranches: newBranchIds,
          allBranchesAccess: Boolean(user.allBranchesAccess),
        },
        reason: String(reason || '').trim(),
        ipAddress: getClientIp(req),
      });
    }

    await AuditLog.create(auditDocs);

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

    const isTargetSuperAdmin = isUserDocSuperAdmin(user);
    const isTargetCompanyAdmin = (user.roles || []).some(isRoleDocCompanyAdmin);
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin) {
      if (isTargetSuperAdmin) {
        return errorResponse(
          res,
          'Forbidden: Only a Super Admin can enable or disable a Super Admin user.',
          'FORBIDDEN',
          403
        );
      }
      if (isTargetCompanyAdmin) {
        return errorResponse(
          res,
          'Forbidden: Only a Super Admin can enable or disable a Company Admin user.',
          'FORBIDDEN',
          403
        );
      }
      const targetCompanies = resolveAssignedCompanyIds(user);
      if (targetCompanies.length === 0 || !targetCompanies.every((c) => assignedCompanyIds.includes(c))) {
        return errorResponse(res, 'Cross-company user status change denied.', 'FORBIDDEN', 403);
      }
    }

    if (isTargetSuperAdmin && status === 'disabled') {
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
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save({ validateBeforeSave: false });

    await AuditLog.create({
      action: 'USER_STATUS_CHANGED',
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      company: resolveAssignedCompanyIds(user)[0] || null,
      performedBy: req.user._id,
      reason: String(req.body?.reason || '').trim(),
      ipAddress: getClientIp(req),
      details: { status: user.status },
    });

    return successResponse(res, {
      message: `User status updated to ${status}.`,
      user: { id: user._id, status: user.status },
    });
  } catch (err) {
    next(err);
  }
}

export async function resetUserPassword(req, res, next) {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;

    const settings = await getOrCreateGlobalSettings();
    const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;

    if (!newPassword || typeof newPassword !== 'string' || !newPassword.trim() || newPassword.length < minPwdLen) {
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

    const user = await User.findById(id).populate('roles');
    if (!user) {
      return errorResponse(res, 'User not found.', 'NOT_FOUND', 404);
    }

    const isTargetSuperAdmin = isUserDocSuperAdmin(user);
    const isTargetCompanyAdmin = (user.roles || []).some(isRoleDocCompanyAdmin);
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);

    if (!req.isSuperAdmin) {
      if (isTargetSuperAdmin) {
        return errorResponse(
          res,
          'Forbidden: Only a Super Admin can reset a Super Admin password.',
          'FORBIDDEN',
          403
        );
      }
      if (isTargetCompanyAdmin) {
        return errorResponse(
          res,
          'Forbidden: Only a Super Admin can reset a Company Admin password.',
          'FORBIDDEN',
          403
        );
      }
      const targetCompanies = resolveAssignedCompanyIds(user);
      if (targetCompanies.length === 0 || !targetCompanies.every((c) => assignedCompanyIds.includes(c))) {
        return errorResponse(res, 'Cross-company password reset denied.', 'FORBIDDEN', 403);
      }
    }

    user.passwordHash = newPassword;
    user.passwordChangedAt = new Date();
    user.mustChangePassword = req.body.requirePasswordChange !== false;
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();

    await AuditLog.create({
      action: 'USER_PASSWORD_RESET',
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      company: resolveAssignedCompanyIds(user)[0] || null,
      performedBy: req.user._id,
      reason: String(req.body?.reason || '').trim(),
      ipAddress: getClientIp(req),
      details: { resetBy: req.user.email },
    });

    return successResponse(res, {
      message: `Password reset successfully for "${user.name}".`,
    });
  } catch (err) {
    next(err);
  }
}

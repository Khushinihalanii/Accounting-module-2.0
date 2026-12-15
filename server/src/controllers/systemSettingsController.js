import { successResponse } from '../utils/response.js';
import {
  getBootstrapPublicSettings,
  getFullSystemSettingsPayload,
  updateGlobalSystemSettings,
  updateCompanySystemConfig,
  serializePublicSettings,
} from '../services/systemSettingsService.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import Company from '../models/Company.js';
import { buildNavigationModuleAccess, getRequestedCompanyId } from '../utils/tenantScope.js';

export async function getPublicSystemSettings(req, res, next) {
  try {
    const data = await getBootstrapPublicSettings();
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getUserSystemContext(req, res, next) {
  try {
    const settingsDoc = await getOrCreateGlobalSettings();
    const companyId = getRequestedCompanyId(req);
    let company = null;

    if (companyId) {
      const canAccessCompany =
        req.isSuperAdmin || (req.assignedCompanyIds || []).includes(companyId);
      if (canAccessCompany) {
        company = await Company.findById(companyId)
          .select('name enabledModules permissionCeilings')
          .lean();
      }
    }

    const publicSettings = serializePublicSettings(settingsDoc);
    const moduleAccess = buildNavigationModuleAccess({
      isSuperAdmin: req.isSuperAdmin,
      isBreederSupervisor: Boolean(req.isBreederSupervisor),
      activeRoleContext: req.activeRoleContext || 'erp',
      userPermissions: req.userPermissions,
      company,
      systemSettings: settingsDoc,
    });

    const crmOverride = company
      ? (settingsDoc.crmConfig?.companyOverrides || []).find(
          (o) => o.company.toString() === company._id.toString()
        ) || null
      : null;

    return successResponse(res, {
      settings: {
        ...publicSettings,
        security: req.isSuperAdmin ? settingsDoc.security : {
          allowCompanyAdminCreateUsers: settingsDoc.security?.allowCompanyAdminCreateUsers !== false,
          allowCompanyAdminCreateRoles: settingsDoc.security?.allowCompanyAdminCreateRoles !== false,
          allowCompanyAdminCloneRoles: settingsDoc.security?.allowCompanyAdminCloneRoles !== false,
          enforcePasswordMinLength: settingsDoc.security?.enforcePasswordMinLength || 8,
        },
      },
      moduleAccess,
      activeCompanyPolicy: company
        ? {
            companyId: company._id,
            enabledModules: company.enabledModules,
            permissionCeilings: company.permissionCeilings,
            crmOverride,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getSystemSettingsAdmin(req, res, next) {
  try {
    const data = await getFullSystemSettingsPayload();
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function patchSystemSettingsAdmin(req, res, next) {
  try {
    const data = await updateGlobalSystemSettings(req.body, req.user._id);
    return successResponse(res, data);
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code || 'VALIDATION_ERROR', message: err.message },
      });
    }
    next(err);
  }
}

export async function patchCompanyModuleConfig(req, res, next) {
  try {
    const data = await updateCompanySystemConfig(req.params.companyId, req.body, req.user._id);
    return successResponse(res, data);
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        success: false,
        error: { code: err.code || 'VALIDATION_ERROR', message: err.message },
      });
    }
    next(err);
  }
}

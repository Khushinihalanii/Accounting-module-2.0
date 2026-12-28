import mongoose from 'mongoose';
import SystemSettings, { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import Company from '../models/Company.js';
import AuditLog from '../models/AuditLog.js';
import {
  ERP_MODULES,
  PLANNED_MODULE_IDS,
  FINANCIAL_ACCOUNTING_MODULE_IDS,
  SUPER_ADMIN_ONLY_MODULES,
  SUPER_ADMIN_ONLY_PERMISSIONS,
  getAllRegisteredPermissions,
} from '../config/modulesRegistry.js';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeHex(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function sanitizeImageOrUrl(val, fallback = '') {
  if (val === undefined) return fallback;
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2 * 1024 * 1024) {
    throw Object.assign(new Error('Branding image exceeds maximum allowed size (1.5 MB).'), {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  }
  if (/[\r\n\0"<>]/.test(trimmed)) {
    throw Object.assign(new Error('Invalid characters in logo URL or image data URI.'), {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  }
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    /^data:image\/(?:png|jpeg|jpg|webp|gif|x-icon);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  throw Object.assign(new Error('Invalid logo URL or image data URI. Allowed formats: PNG, JPG, WEBP, GIF, ICO, or HTTPS URL.'), {
    statusCode: 400,
    code: 'VALIDATION_ERROR',
  });
}

export function serializePublicSettings(doc) {
  const plain = doc?.toObject ? doc.toObject() : doc || {};
  const enabledMap =
    plain.modules?.enabledModules instanceof Map
      ? Object.fromEntries(plain.modules.enabledModules.entries())
      : plain.modules?.enabledModules || {};

  return {
    branding: {
      erpName: plain.branding?.erpName || 'FIDS',
      erpSubtitle: plain.branding?.erpSubtitle || 'Accounting ERP',
      logoUrl: plain.branding?.logoUrl || '',
      faviconUrl: plain.branding?.faviconUrl || '',
    },
    theme: {
      mode: plain.theme?.mode || 'light',
      primaryColor: plain.theme?.primaryColor || '#2563eb',
      secondaryColor: plain.theme?.secondaryColor || '#38bdf8',
      headerColor: plain.theme?.headerColor || '#ffffff',
      sidebarColor: plain.theme?.sidebarColor || '#0f172a',
      backgroundColor: plain.theme?.backgroundColor || '#f8fafc',
    },
    layout: {
      sidebarStyle: plain.layout?.sidebarStyle || 'expanded',
      navigationMode: plain.layout?.navigationMode || 'sidebar',
      density: plain.layout?.density || 'comfortable',
      showModuleBadges: plain.layout?.showModuleBadges !== false,
    },
    modules: {
      showComingSoonModules: plain.modules?.showComingSoonModules !== false,
      enabledModules: enabledMap,
    },
    crmConfig: {
      enabled: Boolean(plain.crmConfig?.enabled),
      defaultPipelineName: plain.crmConfig?.defaultPipelineName || 'Enterprise Sales Pipeline',
      defaultLeadStages: plain.crmConfig?.defaultLeadStages || ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'],
    },
  };
}

export async function getBootstrapPublicSettings() {
  const doc = await getOrCreateGlobalSettings();
  const serialized = serializePublicSettings(doc);
  return {
    branding: serialized.branding,
    theme: serialized.theme,
    layout: serialized.layout,
  };
}

export async function getFullSystemSettingsPayload() {
  const [settingsDoc, companies] = await Promise.all([
    getOrCreateGlobalSettings(),
    Company.find()
      .select('name mailingName city status enabledModules permissionCeilings')
      .sort({ name: 1 })
      .lean(),
  ]);

  const plain = settingsDoc.toObject();
  if (plain.modules?.enabledModules instanceof Map) {
    plain.modules.enabledModules = Object.fromEntries(plain.modules.enabledModules.entries());
  }

  const configurableModules = [
    {
      id: 'financial_accounting',
      name: 'Financial Accounting',
      category: 'Core Accounting',
      comingSoon: false,
      description: 'Core Financial Accounting, Masters, Vouchers, AR/AP & Statements',
    },
    ...PLANNED_MODULE_IDS.map((id) => {
      const m = ERP_MODULES.find((mod) => mod.id === id);
      return {
        id,
        name: m?.name || id,
        category: m?.category || 'Planned Modules',
        comingSoon: Boolean(m?.comingSoon ?? true),
        description: m?.description || '',
      };
    }),
  ];

  const assignablePermissionsCatalog = ERP_MODULES.filter(
    (m) => !SUPER_ADMIN_ONLY_MODULES.includes(m.id)
  ).map((m) => ({
    id: m.id,
    name: m.name,
    category: m.category,
    comingSoon: Boolean(m.comingSoon),
    actions: (m.actions || [])
      .map((a) => ({
        key: a.key,
        name: a.name,
        permissionKey: `${m.id}.${a.key}`,
      }))
      .filter((a) => !SUPER_ADMIN_ONLY_PERMISSIONS.includes(a.permissionKey)),
  }));

  return {
    settings: plain,
    companies,
    configurableModules,
    assignablePermissionsCatalog,
    financialAccountingModuleIds: FINANCIAL_ACCOUNTING_MODULE_IDS,
  };
}

export async function updateGlobalSystemSettings(payload = {}, actorId) {
  const doc = await getOrCreateGlobalSettings();

  if (payload.branding && typeof payload.branding === 'object') {
    if (payload.branding.erpName !== undefined) {
      const n = String(payload.branding.erpName).trim();
      if (!n || n.length > 80) {
        throw Object.assign(new Error('ERP display name must be between 1 and 80 characters.'), {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
        });
      }
      doc.branding.erpName = n;
    }
    if (payload.branding.erpSubtitle !== undefined) {
      doc.branding.erpSubtitle = String(payload.branding.erpSubtitle).trim().slice(0, 100);
    }
    if (payload.branding.logoUrl !== undefined) {
      doc.branding.logoUrl = sanitizeImageOrUrl(payload.branding.logoUrl, doc.branding.logoUrl);
    }
    if (payload.branding.faviconUrl !== undefined) {
      doc.branding.faviconUrl = sanitizeImageOrUrl(payload.branding.faviconUrl, doc.branding.faviconUrl);
    }
  }

  if (payload.theme && typeof payload.theme === 'object') {
    if (payload.theme.mode && ['light', 'dark', 'system'].includes(payload.theme.mode)) {
      doc.theme.mode = payload.theme.mode;
    }
    doc.theme.primaryColor = sanitizeHex(payload.theme.primaryColor, doc.theme.primaryColor);
    doc.theme.secondaryColor = sanitizeHex(payload.theme.secondaryColor, doc.theme.secondaryColor);
    doc.theme.headerColor = sanitizeHex(payload.theme.headerColor, doc.theme.headerColor);
    doc.theme.sidebarColor = sanitizeHex(payload.theme.sidebarColor, doc.theme.sidebarColor);
    doc.theme.backgroundColor = sanitizeHex(payload.theme.backgroundColor, doc.theme.backgroundColor);
  }

  if (payload.layout && typeof payload.layout === 'object') {
    if (['expanded', 'compact'].includes(payload.layout.sidebarStyle)) {
      doc.layout.sidebarStyle = payload.layout.sidebarStyle;
    }
    if (['sidebar', 'topbar_sidebar'].includes(payload.layout.navigationMode)) {
      doc.layout.navigationMode = payload.layout.navigationMode;
    }
    if (['comfortable', 'compact'].includes(payload.layout.density)) {
      doc.layout.density = payload.layout.density;
    }
    if (typeof payload.layout.showModuleBadges === 'boolean') {
      doc.layout.showModuleBadges = payload.layout.showModuleBadges;
    }
  }

  if (payload.modules && typeof payload.modules === 'object') {
    if (typeof payload.modules.showComingSoonModules === 'boolean') {
      doc.modules.showComingSoonModules = payload.modules.showComingSoonModules;
    }
    if (payload.modules.enabledModules && typeof payload.modules.enabledModules === 'object') {
      const current = doc.modules.enabledModules || new Map();
      for (const [k, v] of Object.entries(payload.modules.enabledModules)) {
        if (typeof v === 'boolean') {
          current.set(k, v);
        }
      }
      doc.modules.enabledModules = current;
      doc.markModified('modules.enabledModules');
    }
  }

  if (payload.crmConfig && typeof payload.crmConfig === 'object') {
    if (typeof payload.crmConfig.enabled === 'boolean') {
      doc.crmConfig.enabled = payload.crmConfig.enabled;
    }
    if (payload.crmConfig.defaultPipelineName !== undefined) {
      doc.crmConfig.defaultPipelineName = String(payload.crmConfig.defaultPipelineName).trim() || 'Enterprise Sales Pipeline';
    }
    if (Array.isArray(payload.crmConfig.defaultLeadStages)) {
      const cleanStages = payload.crmConfig.defaultLeadStages.map((s) => String(s).trim()).filter(Boolean);
      if (cleanStages.length > 0) doc.crmConfig.defaultLeadStages = cleanStages;
    }
    if (typeof payload.crmConfig.autoAssignLeads === 'boolean') {
      doc.crmConfig.autoAssignLeads = payload.crmConfig.autoAssignLeads;
    }
  }

  if (payload.security && typeof payload.security === 'object') {
    if (typeof payload.security.allowCompanyAdminCreateUsers === 'boolean') {
      doc.security.allowCompanyAdminCreateUsers = payload.security.allowCompanyAdminCreateUsers;
    }
    if (typeof payload.security.allowCompanyAdminCreateRoles === 'boolean') {
      doc.security.allowCompanyAdminCreateRoles = payload.security.allowCompanyAdminCreateRoles;
    }
    if (typeof payload.security.allowCompanyAdminCloneRoles === 'boolean') {
      doc.security.allowCompanyAdminCloneRoles = payload.security.allowCompanyAdminCloneRoles;
    }
    if (payload.security.maxCustomRolesPerCompany !== undefined) {
      const val = Number(payload.security.maxCustomRolesPerCompany);
      if (Number.isFinite(val) && val >= 1 && val <= 500) {
        doc.security.maxCustomRolesPerCompany = val;
      }
    }
    if (payload.security.maxUsersPerCompany !== undefined) {
      const val = Number(payload.security.maxUsersPerCompany);
      if (Number.isFinite(val) && val >= 1 && val <= 10000) {
        doc.security.maxUsersPerCompany = val;
      }
    }
    if (payload.security.enforcePasswordMinLength !== undefined) {
      const val = Number(payload.security.enforcePasswordMinLength);
      if (Number.isFinite(val) && val >= 6 && val <= 64) {
        doc.security.enforcePasswordMinLength = val;
      }
    }
    if (Array.isArray(payload.security.companyAdminRestrictedModules)) {
      doc.security.companyAdminRestrictedModules = Array.from(
        new Set([
          ...payload.security.companyAdminRestrictedModules.map((s) => String(s).trim()).filter(Boolean),
          'system_settings',
        ])
      );
    }
  }

  doc.updatedBy = actorId || null;
  await doc.save();

  await AuditLog.create({
    action: 'SYSTEM_SETTINGS_UPDATED',
    targetId: doc._id,
    targetName: 'Global ERP Configuration',
    performedBy: actorId,
    details: { sectionsUpdated: Object.keys(payload) },
  });

  return getFullSystemSettingsPayload();
}

export async function updateCompanySystemConfig(companyId, payload = {}, actorId) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    throw Object.assign(new Error('Invalid company ID format.'), {
      statusCode: 400,
      code: 'INVALID_ID',
    });
  }

  const company = await Company.findById(companyId);
  if (!company) {
    throw Object.assign(new Error('Company not found.'), {
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  }

  const validPerms = new Set(getAllRegisteredPermissions());
  const oldEnabledModules = Array.isArray(company.enabledModules) ? [...company.enabledModules] : null;
  const oldPermissionCeilings = Array.isArray(company.permissionCeilings)
    ? [...company.permissionCeilings]
    : null;

  if (payload.enabledModules !== undefined) {
    if (payload.enabledModules === null) {
      company.enabledModules = null;
    } else if (Array.isArray(payload.enabledModules)) {
      const cleanedModules = Array.from(
        new Set(payload.enabledModules.map((m) => String(m).trim()).filter(Boolean))
      );
      company.enabledModules = cleanedModules;
    }
  }

  if (payload.permissionCeilings !== undefined) {
    if (payload.permissionCeilings === null) {
      company.permissionCeilings = null;
    } else if (Array.isArray(payload.permissionCeilings)) {
      const cleanedCeilings = Array.from(
        new Set(
          payload.permissionCeilings.filter(
            (p) => validPerms.has(p) && !SUPER_ADMIN_ONLY_PERMISSIONS.includes(p)
          )
        )
      );
      company.permissionCeilings = cleanedCeilings;
    }
  }

  company.updatedBy = actorId || company.updatedBy;
  await company.save();

  if (payload.crmOverride && typeof payload.crmOverride === 'object') {
    const settingsDoc = await getOrCreateGlobalSettings();
    const overrides = settingsDoc.crmConfig.companyOverrides || [];
    const idx = overrides.findIndex((o) => o.company.toString() === company._id.toString());
    const nextOverride = {
      company: company._id,
      enabled: Boolean(payload.crmOverride.enabled),
      pipelineName:
        String(payload.crmOverride.pipelineName || '').trim() ||
        settingsDoc.crmConfig.defaultPipelineName,
      leadStages: Array.isArray(payload.crmOverride.leadStages)
        ? payload.crmOverride.leadStages.map((s) => String(s).trim()).filter(Boolean)
        : settingsDoc.crmConfig.defaultLeadStages,
    };

    if (idx >= 0) {
      overrides[idx] = nextOverride;
    } else {
      overrides.push(nextOverride);
    }
    settingsDoc.crmConfig.companyOverrides = overrides;
    settingsDoc.updatedBy = actorId;
    await settingsDoc.save();
  }

  await AuditLog.create({
    action: payload.permissionCeilings !== undefined ? 'COMPANY_CEILING_CHANGED' : 'COMPANY_MODULE_POLICY_UPDATED',
    targetType: 'CompanyPolicy',
    targetId: company._id,
    targetName: company.name,
    company: company._id,
    performedBy: actorId,
    oldValues: {
      enabledModules: oldEnabledModules,
      permissionCeilings: oldPermissionCeilings,
    },
    newValues: {
      enabledModules: company.enabledModules,
      permissionCeilings: company.permissionCeilings,
    },
    reason: String(payload.reason || '').trim(),
    details: {
      enabledModulesCount: company.enabledModules ? company.enabledModules.length : 'default_all',
      permissionCeilingsCount: company.permissionCeilings ? company.permissionCeilings.length : 'default_unrestricted',
    },
  });

  return {
    company: {
      _id: company._id,
      name: company.name,
      enabledModules: company.enabledModules,
      permissionCeilings: company.permissionCeilings,
    },
  };
}

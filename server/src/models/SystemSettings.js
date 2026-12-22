import mongoose from 'mongoose';

const crmCompanyOverrideSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    enabled: { type: Boolean, default: true },
    pipelineName: { type: String, trim: true, default: 'Enterprise Sales Pipeline' },
    leadStages: {
      type: [String],
      default: () => ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'],
    },
  },
  { _id: false }
);

const systemSettingsSchema = new mongoose.Schema(
  {
    configKey: {
      type: String,
      default: 'global',
      unique: true,
      immutable: true,
    },
    branding: {
      erpName: { type: String, trim: true, maxlength: 80, default: 'FIDS' },
      erpSubtitle: { type: String, trim: true, maxlength: 100, default: 'Accounting ERP' },
      logoUrl: { type: String, trim: true, maxlength: 500000, default: '' },
      faviconUrl: { type: String, trim: true, maxlength: 100000, default: '' },
    },
    theme: {
      mode: {
        type: String,
        enum: ['light', 'dark', 'system'],
        default: 'light',
      },
      primaryColor: { type: String, trim: true, default: '#2563eb' },
      secondaryColor: { type: String, trim: true, default: '#38bdf8' },
      headerColor: { type: String, trim: true, default: '#ffffff' },
      sidebarColor: { type: String, trim: true, default: '#0f172a' },
      backgroundColor: { type: String, trim: true, default: '#f8fafc' },
    },
    layout: {
      sidebarStyle: {
        type: String,
        enum: ['expanded', 'compact'],
        default: 'expanded',
      },
      navigationMode: {
        type: String,
        enum: ['sidebar', 'topbar_sidebar'],
        default: 'sidebar',
      },
      density: {
        type: String,
        enum: ['comfortable', 'compact'],
        default: 'comfortable',
      },
      showModuleBadges: { type: Boolean, default: true },
    },
    modules: {
      showComingSoonModules: { type: Boolean, default: true },
      enabledModules: {
        type: Map,
        of: Boolean,
        default: () => ({
          financial_accounting: true,
          inventory_management: true,
          purchasing: true,
          sales_distribution: true,
          production_management: true,
          hr_payroll: true,
          mis: true,
          mis_reports: true,
          crm: true,
        }),
      },
    },
    crmConfig: {
      enabled: { type: Boolean, default: false },
      defaultPipelineName: { type: String, trim: true, default: 'Enterprise Sales Pipeline' },
      defaultLeadStages: {
        type: [String],
        default: () => ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'],
      },
      autoAssignLeads: { type: Boolean, default: false },
      companyOverrides: {
        type: [crmCompanyOverrideSchema],
        default: [],
      },
    },
    security: {
      allowCompanyAdminCreateUsers: { type: Boolean, default: true },
      allowCompanyAdminCreateRoles: { type: Boolean, default: true },
      allowCompanyAdminCloneRoles: { type: Boolean, default: true },
      maxCustomRolesPerCompany: { type: Number, min: 1, max: 500, default: 50 },
      maxUsersPerCompany: { type: Number, min: 1, max: 10000, default: 500 },
      enforcePasswordMinLength: { type: Number, min: 6, max: 64, default: 8 },
      companyAdminRestrictedModules: {
        type: [String],
        default: () => ['companies', 'groups', 'system_settings'],
      },
    },
    fpoConfig: {
      registrationTypes: {
        type: [
          {
            code: { type: String, trim: true, uppercase: true, required: true },
            label: { type: String, trim: true, required: true },
            idType: { type: String, enum: ['CIN', 'REG_NO'], default: 'REG_NO' },
            active: { type: Boolean, default: true },
          },
        ],
        default: undefined,
      },
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const SystemSettings = mongoose.model('SystemSettings', systemSettingsSchema);

export async function getOrCreateGlobalSettings() {
  let doc = await SystemSettings.findOne({ configKey: 'global' });
  if (!doc) {
    try {
      doc = await SystemSettings.create({ configKey: 'global' });
    } catch (err) {
      if (err?.code === 11000) {
        doc = await SystemSettings.findOne({ configKey: 'global' });
      } else {
        throw err;
      }
    }
  }
  return doc;
}

export default SystemSettings;

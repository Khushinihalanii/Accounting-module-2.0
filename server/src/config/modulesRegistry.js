/**
 * Centralized ERP Module & Security Permission Registry
 * Defines all registered modules, stable identifiers, and supported actions.
 * Adding a new module to the ERP only requires registering it here.
 */

export const ERP_MODULES = [
  {
    id: 'dashboard',
    name: 'Dashboard & Analytics',
    description: 'System overview, financial summaries, and cross-company statistical indicators',
    category: 'General',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Analytics', description: 'Access financial summaries and statistical charts' },
    ],
  },
  {
    id: 'companies',
    name: 'Company Management',
    description: 'Statutory company profiles, financial years, currency, and multi-company setup',
    category: 'Company Administration',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Companies', description: 'View company profiles and legal information' },
      { key: 'create', actionType: 'create', name: 'Create Companies', description: 'Register new legal accounting entities' },
      { key: 'update', actionType: 'edit', name: 'Edit Companies', description: 'Update statutory information and configuration' },
      { key: 'archive', actionType: 'delete', name: 'Archive Companies', description: 'Decommission or restore company records' },
    ],
  },
  {
    id: 'groups',
    name: 'Group Companies',
    description: 'Corporate parent-child holding groupings and multi-company consolidation',
    category: 'Company Administration',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Group Companies', description: 'View corporate groups and member company lists' },
      { key: 'manage', actionType: 'edit', name: 'Manage Group Companies', description: 'Configure corporate groups and link subsidiaries' },
    ],
  },
  {
    id: 'branches',
    name: 'Branch Management',
    description: 'Multi-branch operations, GSTIN units, and regional branches',
    category: 'Company Administration',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Branches', description: 'View operational branch offices' },
      { key: 'create', actionType: 'create', name: 'Create Branches', description: 'Register new branch office locations' },
      { key: 'update', actionType: 'edit', name: 'Edit Branches', description: 'Update branch contact and address details' },
      { key: 'delete', actionType: 'delete', name: 'Delete Branches', description: 'Decommission or delete operational branch records' },
      { key: 'manage', actionType: 'edit', name: 'Manage Branches', description: 'Administer branch operations' },
    ],
  },
  {
    id: 'accounting_groups',
    name: 'Chart of Accounts (Groups)',
    description: 'Hierarchical 28 Tally-standard primary groups and custom accounting sub-structures',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Accounting Groups', description: 'Inspect chart of accounts and group hierarchies' },
      { key: 'create', actionType: 'create', name: 'Create Accounting Groups', description: 'Add custom subgroups under parent groups' },
      { key: 'update', actionType: 'edit', name: 'Edit Accounting Groups', description: 'Modify subgroup titles and parent relationships' },
      { key: 'delete', actionType: 'delete', name: 'Delete Accounting Groups', description: 'Remove unused custom accounting subgroups' },
    ],
  },
  {
    id: 'ledgers',
    name: 'Ledgers & Accounts',
    description: 'General ledger master accounts, debtors, creditors, bank, cash, and tax heads',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Ledgers', description: 'Browse ledger books, opening balances, and contact data' },
      { key: 'create', actionType: 'create', name: 'Create Ledgers', description: 'Add new ledger accounts under parent groups' },
      { key: 'update', actionType: 'edit', name: 'Edit Ledgers', description: 'Alter ledger settings, nature, and opening figures' },
      { key: 'delete', actionType: 'delete', name: 'Delete Ledgers', description: 'Delete custom ledgers with no historical transactions' },
      { key: 'export', actionType: 'export', name: 'Export Ledgers', description: 'Export ledger master accounts and contact sheets' },
    ],
  },
  {
    id: 'cost_categories',
    name: 'Cost Categories',
    description: 'Cost categories for multi-dimensional revenue and expenditure classification',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Cost Categories', description: 'Browse and inspect cost categories' },
      { key: 'create', actionType: 'create', name: 'Create Cost Categories', description: 'Add new cost categories' },
      { key: 'update', actionType: 'edit', name: 'Edit Cost Categories', description: 'Alter cost category details and status' },
      { key: 'delete', actionType: 'delete', name: 'Delete Cost Categories', description: 'Remove unused cost categories' },
    ],
  },
  {
    id: 'cost_centres',
    name: 'Cost Centres',
    description: 'Hierarchical cost centres for departmental, project, and unit expenditure tracking',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Cost Centres', description: 'Browse cost centres and parent-child hierarchies' },
      { key: 'create', actionType: 'create', name: 'Create Cost Centres', description: 'Create new cost centres under cost categories' },
      { key: 'update', actionType: 'edit', name: 'Edit Cost Centres', description: 'Alter cost centre details and relationships' },
      { key: 'delete', actionType: 'delete', name: 'Delete Cost Centres', description: 'Remove eligible cost centres' },
    ],
  },
  {
    id: 'voucher_types',
    name: 'Voucher Types Management',
    description: 'Core 18 Tally voucher types, automated numbering schemes, and custom types',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Voucher Types', description: 'View predefined and user-created voucher categories' },
      { key: 'create', actionType: 'create', name: 'Create Voucher Types', description: 'Define custom series and specialized voucher classes' },
      { key: 'update', actionType: 'edit', name: 'Edit Voucher Types', description: 'Alter numbering formats, prefixes, and print titles' },
      { key: 'delete', actionType: 'delete', name: 'Delete Voucher Types', description: 'Remove eligible custom voucher types' },
    ],
  },
  {
    id: 'tds_configuration',
    name: 'TDS Configuration Master',
    description: 'TDS rules, section 194Q/194C/194J thresholds, GST calculation treatment, and accounting mappings',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View TDS Rules', description: 'Inspect configured TDS sections and thresholds' },
      { key: 'create', actionType: 'create', name: 'Create TDS Rules', description: 'Define new TDS deduction rules and parameters' },
      { key: 'update', actionType: 'edit', name: 'Edit TDS Rules', description: 'Modify TDS rates, thresholds, and GST treatments' },
      { key: 'delete', actionType: 'delete', name: 'Delete TDS Rules', description: 'Decommission or delete TDS rules' },
    ],
  },
  {
    id: 'service_charges_others',
    name: 'Service Charges - Others Master',
    description: 'Service charge master configurations, expense accounts, vendor links and TDS parameters',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Service Charges', description: 'Inspect service charge configurations' },
      { key: 'create', actionType: 'create', name: 'Create Service Charges', description: 'Define new service charge masters' },
      { key: 'update', actionType: 'edit', name: 'Edit Service Charges', description: 'Modify service charge details and TDS mapping' },
      { key: 'delete', actionType: 'delete', name: 'Delete Service Charges', description: 'Decommission or delete service charge records' },
    ],
  },
  {
    id: 'budgets',
    name: 'Budget Management',
    description: 'Tally-style budget masters, group/ledger/cost-centre allocations, and budget vs actual reporting',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Budgets', description: 'Inspect budgets, allocations, and variance reports' },
      { key: 'create', actionType: 'create', name: 'Create Budgets', description: 'Define new financial budgets and allocations' },
      { key: 'update', actionType: 'edit', name: 'Edit Budgets', description: 'Modify budget targets, periods, and allocations' },
      { key: 'delete', actionType: 'delete', name: 'Delete Budgets', description: 'Remove inactive or unutilized budget records' },
    ],
  },
  {
    id: 'interest_calculation',
    name: 'Interest Calculation',
    description: 'TallyPrime-inspired interest parameters, overdue bill-wise interest calculation, and voucher posting',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Interest Calculations', description: 'Inspect interest rules, calculations, and reports' },
      { key: 'configure', actionType: 'edit', name: 'Configure Interest Rules', description: 'Define interest parameters and ledger applicability' },
      { key: 'calculate', actionType: 'create', name: 'Calculate Interest', description: 'Run interest calculations on overdue bills' },
      { key: 'post', actionType: 'create', name: 'Post Interest Vouchers', description: 'Generate accounting vouchers for calculated interest' },
    ],
  },
  {
    id: 'credit_limits',
    name: 'Credit Limits & Outstanding Management',
    description: 'TallyPrime-inspired party credit limits, bill-wise receivables & payables outstanding tracking, ageing analysis, and limit override audits',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Outstanding & Credit Limits', description: 'Inspect receivables, payables, ageing, and credit limit reports' },
      { key: 'manage', actionType: 'edit', name: 'Configure Credit Limits', description: 'Configure ledger credit limits, periods, and enforcement rules' },
      { key: 'override', actionType: 'approve', name: 'Override Credit Limits', description: 'Authorize and override credit limits when posting vouchers' },
    ],
  },
    {
    id: 'banking',
    name: 'Banking & Bank Reconciliation',
    description: 'TallyPrime-inspired bank account management, Bank Reconciliation Statement (BRS), CSV statement import, and bank/cash books',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Banking & BRS', description: 'Inspect bank accounts, reconciliation statements, and bank/cash books' },
      { key: 'reconcile', actionType: 'edit', name: 'Reconcile Bank Transactions', description: 'Match statement entries, enter bank clearing dates, and mark transactions reconciled' },
      { key: 'unmatch', actionType: 'approve', name: 'Unmatch / Reverse Reconciliation', description: 'Revert reconciled status and unmatch bank entries with audit trail' },
      { key: 'import_statement', actionType: 'create', name: 'Import Bank Statements', description: 'Upload and map CSV bank statements' },
    ],
  },
{
    id: 'vouchers',
    name: 'Voucher Management',
    description: 'Accounting vouchers (Payment, Receipt, Journal, Contra, Sales, Purchase)',
    category: 'Transactions',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Vouchers', description: 'Inspect voucher entries, dates, amounts, and narrations' },
      { key: 'create', actionType: 'create', name: 'Post Vouchers', description: 'Create and post financial accounting vouchers' },
      { key: 'update', actionType: 'edit', name: 'Edit Vouchers', description: 'Modify unposted or adjustable voucher entries' },
      { key: 'delete', actionType: 'delete', name: 'Cancel Vouchers', description: 'Cancel or delete accounting voucher records' },
      { key: 'approve', actionType: 'approve', name: 'Approve Vouchers', description: 'Approve draft or pending vouchers for formal posting' },
      { key: 'print', actionType: 'print', name: 'Print Vouchers', description: 'Generate and print official accounting voucher slips' },
    ],
  },
  {
    id: 'transactions',
    name: 'Journal Ledger Stream',
    description: 'Underlying double-entry debit/credit ledger audit entries',
    category: 'Transactions',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Journal Transactions', description: 'Read double-entry ledger audit streams' },
      { key: 'create', actionType: 'create', name: 'Record Transactions', description: 'Direct posting into double-entry ledger stream' },
      { key: 'update', actionType: 'edit', name: 'Adjust Transactions', description: 'Perform authorized financial balance adjustments' },
    ],
  },
  {
    id: 'reports',
    name: 'Financial Reports',
    description: 'Balance Sheet, Profit & Loss, Trial Balance, Cash Flow, and Day Book',
    category: 'Reporting',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Financial Reports', description: 'Generate and view accounting balance statements' },
      { key: 'export', actionType: 'export', name: 'Export Reports', description: 'Export balance sheets and financial statements to Excel/CSV' },
      { key: 'print', actionType: 'print', name: 'Print Reports', description: 'Print formal audit reports and financial summaries' },
    ],
  },
  {
    id: 'users',
    name: 'User Management',
    description: 'User authentication credentials, status controls, and company access assignment',
    category: 'Administration',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Users', description: 'Browse user directory and access profiles' },
      { key: 'create', actionType: 'create', name: 'Create Users', description: 'Provision new employee user credentials' },
      { key: 'update', actionType: 'edit', name: 'Edit Users', description: 'Update employee roles and authorized companies' },
      { key: 'disable', actionType: 'delete', name: 'Disable / Activate Users', description: 'Enable or suspend user access to ERP' },
    ],
  },
  {
    id: 'roles',
    name: 'Role & Permission Management',
    description: 'Role-based access control, security profiles, and custom permission matrices',
    category: 'Administration',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Roles', description: 'Inspect role profiles and granted permissions' },
      { key: 'create', actionType: 'create', name: 'Create Custom Roles', description: 'Build and configure custom access roles' },
      { key: 'update', actionType: 'edit', name: 'Edit Roles', description: 'Modify custom role permissions and assign staff' },
      { key: 'delete', actionType: 'delete', name: 'Delete Custom Roles', description: 'Permanently remove unassigned custom roles' },
    ],
  },
];

/**
 * Returns all permission keys supported across all modules.
 * Includes module.action keys plus module.manage for full control over that module.
 */
export function getAllRegisteredPermissions() {
  const permissions = new Set();
  for (const mod of ERP_MODULES) {
    for (const act of mod.actions) {
      permissions.add(`${mod.id}.${act.key}`);
    }
    // Every module supports a combined 'manage' permission key
    permissions.add(`${mod.id}.manage`);
  }
  return Array.from(permissions);
}

/**
 * Maps a list of permissions, expanding any `<module>.manage` to all configured actions for that module.
 */
export function expandEffectivePermissions(permissions = []) {
  const expanded = new Set();
  const permSet = new Set(permissions);

  for (const mod of ERP_MODULES) {
    const hasManage = permSet.has(`${mod.id}.manage`);
    for (const act of mod.actions) {
      const specificKey = `${mod.id}.${act.key}`;
      if (hasManage || permSet.has(specificKey)) {
        expanded.add(specificKey);
      }
    }
    if (hasManage) {
      expanded.add(`${mod.id}.manage`);
    }
  }

  // Preserve any custom or unrecognized keys
  for (const p of permissions) {
    expanded.add(p);
  }

  return Array.from(expanded);
}

/**
 * Sensitive administrative modules excluded from custom role permission selection.
 * These modules cannot be granted via custom roles to prevent unauthorized administrative escalation.
 */
export const CUSTOM_ROLE_EXCLUDED_MODULES = ['system_settings'];

export const PLANNED_MODULE_IDS = [
  'inventory_management',
  'purchasing',
  'sales_distribution',
  'production_management',
  'hr_payroll',
  'mis',
  'mis_reports',
  'crm',
];

export const SUPER_ADMIN_ONLY_MODULES = ['system_settings', 'groups'];

export const SUPER_ADMIN_ONLY_PERMISSIONS = [
  'companies.create',
  'companies.update',
  'companies.archive',
  'groups.manage',
  'system_settings.read',
  'system_settings.update',
  'system_settings.manage',
];

export const FINANCIAL_ACCOUNTING_MODULE_IDS = [
  'accounting_groups',
  'ledgers',
  'cost_categories',
  'cost_centres',
  'voucher_types',
  'tds_configuration',
  'service_charges_others',
  'budgets',
  'interest_calculation',
  'credit_limits',
  'banking',
  'vouchers',
  'transactions',
  'reports',
];

export const PLANNED_AND_ADMIN_MODULES = [
  {
    id: 'inventory_management',
    name: 'Inventory Management',
    description: 'Stock items, warehouses, batches, stock valuation, and inventory movements (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View Inventory', description: 'View Inventory Management module and stock structure', actionType: 'view' },
      { key: 'create', name: 'Create Stock Entries', description: 'Create items, bins, and stock entries', actionType: 'create' },
      { key: 'update', name: 'Edit Inventory', description: 'Edit stock records and warehouse settings', actionType: 'edit' },
      { key: 'delete', name: 'Delete Inventory', description: 'Delete draft stock entries or unused items', actionType: 'delete' },
      { key: 'approve', name: 'Approve / Reject Stock', description: 'Approve or reject inventory adjustments and transfers', actionType: 'approve' },
      { key: 'export', name: 'Export Inventory', description: 'Export stock registers and valuation summaries', actionType: 'export' },
      { key: 'print', name: 'Print Inventory', description: 'Print stock reports and bin slips', actionType: 'print' },
      { key: 'import', name: 'Import Inventory', description: 'Bulk import item masters and opening stock', actionType: 'import' },
    ],
  },
  {
    id: 'purchasing',
    name: 'Purchasing',
    description: 'Purchase requisitions, RFQs, purchase orders, GRN, and supplier procurement workflows (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View Purchasing', description: 'View Purchasing module and procurement records', actionType: 'view' },
      { key: 'create', name: 'Create Purchase Orders', description: 'Create requisitions, POs, and GRNs', actionType: 'create' },
      { key: 'update', name: 'Edit Purchase Orders', description: 'Modify draft purchase documents', actionType: 'edit' },
      { key: 'delete', name: 'Delete Purchase Orders', description: 'Remove cancelled or draft purchase entries', actionType: 'delete' },
      { key: 'approve', name: 'Approve / Reject PO', description: 'Approve or reject purchase requisitions and POs', actionType: 'approve' },
      { key: 'export', name: 'Export Purchasing', description: 'Export procurement schedules and PO logs', actionType: 'export' },
      { key: 'print', name: 'Print Purchase Docs', description: 'Print purchase orders and GRN slips', actionType: 'print' },
    ],
  },
  {
    id: 'sales_distribution',
    name: 'Sales And Distribution',
    description: 'Quotations, sales orders, dispatch notes, delivery challans, and distribution (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View Sales & Distribution', description: 'View Sales and Distribution module', actionType: 'view' },
      { key: 'create', name: 'Create Sales Orders', description: 'Create quotations, sales orders, and dispatches', actionType: 'create' },
      { key: 'update', name: 'Edit Sales Orders', description: 'Edit pending orders and dispatch plans', actionType: 'edit' },
      { key: 'delete', name: 'Delete Sales Orders', description: 'Delete draft sales orders and quotes', actionType: 'delete' },
      { key: 'approve', name: 'Approve / Reject Orders', description: 'Approve or reject sales quotes and dispatches', actionType: 'approve' },
      { key: 'export', name: 'Export Sales Data', description: 'Export order registers and dispatch summaries', actionType: 'export' },
      { key: 'print', name: 'Print Sales Docs', description: 'Print quotations and delivery challans', actionType: 'print' },
    ],
  },
  {
    id: 'production_management',
    name: 'Production Management',
    description: 'Bill of Materials, work orders, production schedules, and shop floor control (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View Production', description: 'View Production Management module', actionType: 'view' },
      { key: 'create', name: 'Create Work Orders', description: 'Create BOMs and production work orders', actionType: 'create' },
      { key: 'update', name: 'Edit Work Orders', description: 'Modify routing steps and work order status', actionType: 'edit' },
      { key: 'delete', name: 'Delete Work Orders', description: 'Remove unstarted work orders', actionType: 'delete' },
      { key: 'approve', name: 'Approve / Reject Production', description: 'Approve or reject production runs and QA holds', actionType: 'approve' },
      { key: 'export', name: 'Export Production', description: 'Export production schedules and yield logs', actionType: 'export' },
      { key: 'print', name: 'Print Job Cards', description: 'Print work orders and job cards', actionType: 'print' },
    ],
  },
  {
    id: 'hr_payroll',
    name: 'HR And Payroll',
    description: 'Employee attendance, leave management, payroll processing, and statutory compliance (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View HR & Payroll', description: 'View HR And Payroll module', actionType: 'view' },
      { key: 'create', name: 'Create Payroll Runs', description: 'Create employee payroll and attendance batches', actionType: 'create' },
      { key: 'update', name: 'Edit HR & Payroll', description: 'Update pay structures and attendance records', actionType: 'edit' },
      { key: 'delete', name: 'Delete Payroll Drafts', description: 'Delete draft payroll batches', actionType: 'delete' },
      { key: 'approve', name: 'Approve / Reject Payroll', description: 'Approve or reject leave requests and payroll runs', actionType: 'approve' },
      { key: 'export', name: 'Export Payroll', description: 'Export salary sheets and compliance filings', actionType: 'export' },
      { key: 'print', name: 'Print Payslips', description: 'Print payslips and HR registers', actionType: 'print' },
      { key: 'import', name: 'Import Attendance', description: 'Import biometric attendance and salary inputs', actionType: 'import' },
    ],
  },
  {
    id: 'mis',
    name: 'MIS',
    description: 'Management Information System executive workspace (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View MIS', description: 'Access MIS navigation and KPI overview', actionType: 'view' },
      { key: 'export', name: 'Export MIS Briefs', description: 'Export executive MIS summaries', actionType: 'export' },
      { key: 'print', name: 'Print MIS Briefs', description: 'Print executive dashboards', actionType: 'print' },
    ],
  },
  {
    id: 'mis_reports',
    name: 'MIS Reports',
    description: 'Executive MIS intelligence, variance analytics, and board reports (Coming Soon)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View MIS Reports', description: 'View MIS Reports under MIS module', actionType: 'view' },
      { key: 'export', name: 'Export MIS Reports', description: 'Export MIS analytics to spreadsheets', actionType: 'export' },
      { key: 'print', name: 'Print MIS Reports', description: 'Print management pack reports', actionType: 'print' },
    ],
  },
  {
    id: 'crm',
    name: 'CRM',
    description: 'Customer relationship pipeline configuration & lead stages (Coming Soon / Super Admin Config)',
    category: 'Planned Modules',
    comingSoon: true,
    actions: [
      { key: 'read', name: 'View CRM', description: 'View CRM settings and pipeline overview', actionType: 'view' },
      { key: 'create', name: 'Create CRM Leads', description: 'Create CRM pipeline entries', actionType: 'create' },
      { key: 'update', name: 'Edit CRM Records', description: 'Update CRM pipeline stages and records', actionType: 'edit' },
      { key: 'delete', name: 'Delete CRM Records', description: 'Delete CRM entries', actionType: 'delete' },
      { key: 'export', name: 'Export CRM Data', description: 'Export pipeline data', actionType: 'export' },
      { key: 'import', name: 'Import CRM Data', description: 'Import leads and contacts', actionType: 'import' },
    ],
  },
  {
    id: 'system_settings',
    name: 'System Settings / ERP Configuration',
    description: 'Super Admin ERP branding, themes, layout, CRM configuration, and security policies',
    category: 'Administration',
    superAdminOnly: true,
    actions: [
      { key: 'read', name: 'View System Settings', description: 'View global ERP configuration (Super Admin only)', actionType: 'view' },
      { key: 'update', name: 'Modify System Settings', description: 'Configure ERP branding, themes, modules, and limits', actionType: 'edit' },
    ],
  },
];

for (const mod of PLANNED_AND_ADMIN_MODULES) {
  if (!ERP_MODULES.some((existing) => existing.id === mod.id)) {
    ERP_MODULES.push(mod);
  }
}

/**
 * Returns default permission list for the system Company Admin role.
 * Excludes Super Admin-only permissions (company create/archive, groups, system_settings).
 */
export function getCompanyAdminDefaultPermissions() {
  const perms = [];
  for (const mod of ERP_MODULES) {
    if (SUPER_ADMIN_ONLY_MODULES.includes(mod.id)) continue;
    for (const act of mod.actions || []) {
      const key = `${mod.id}.${act.key}`;
      if (!SUPER_ADMIN_ONLY_PERMISSIONS.includes(key)) {
        perms.push(key);
      }
    }
  }
  return Array.from(new Set(perms));
}

/**
 * Check if a module is enabled globally and at the company level.
 */
export function isModuleEnabledForCompany(moduleId, company = null, systemSettings = null) {
  const globalMap = systemSettings?.modules?.enabledModules;
  if (globalMap) {
    const val = typeof globalMap.get === 'function' ? globalMap.get(moduleId) : globalMap[moduleId];
    if (val === false) return false;
  }

  if (PLANNED_MODULE_IDS.includes(moduleId) && systemSettings?.modules?.showComingSoonModules === false) {
    return false;
  }

  if (company && Array.isArray(company.enabledModules)) {
    // Handle umbrella financial_accounting check vs sub-module ids
    if (FINANCIAL_ACCOUNTING_MODULE_IDS.includes(moduleId)) {
      const hasAnyFinancial =
        company.enabledModules.includes('financial_accounting') ||
        company.enabledModules.includes(moduleId);
      return hasAnyFinancial;
    }
    return company.enabledModules.includes(moduleId);
  }

  return true;
}

export const ADMIN_MODULE_IDS = ['companies', 'branches', 'users', 'roles'];

/**
 * High-Level ERP Modules for simplified Company-Admin & Enterprise Role Management UI.
 * Groups all underlying granular permissions into the 11 main ERP modules cleanly.
 */
export const HIGH_LEVEL_ERP_MODULES = [
  {
    id: 'financial_accounting',
    name: 'Financial Accounting',
    description: 'Accounting masters, Chart of Accounts, ledgers, vouchers, banking, AR/AP & financial statements',
    category: 'Core ERP',
    comingSoon: false,
    actionBuckets: {
      view: [
        'dashboard.read',
        'accounting_groups.read',
        'ledgers.read',
        'cost_categories.read',
        'cost_centres.read',
        'voucher_types.read',
        'tds_configuration.read',
        'service_charges_others.read',
        'budgets.read',
        'interest_calculation.read',
        'credit_limits.read',
        'banking.read',
        'vouchers.read',
        'transactions.read',
        'reports.read',
      ],
      create: [
        'accounting_groups.create',
        'ledgers.create',
        'cost_categories.create',
        'cost_centres.create',
        'voucher_types.create',
        'tds_configuration.create',
        'service_charges_others.create',
        'budgets.create',
        'interest_calculation.calculate',
        'interest_calculation.post',
        'vouchers.create',
        'transactions.create',
      ],
      edit: [
        'accounting_groups.update',
        'ledgers.update',
        'cost_categories.update',
        'cost_centres.update',
        'voucher_types.update',
        'tds_configuration.update',
        'service_charges_others.update',
        'budgets.update',
        'interest_calculation.configure',
        'credit_limits.manage',
        'banking.reconcile',
        'vouchers.update',
        'transactions.update',
      ],
      delete: [
        'accounting_groups.delete',
        'ledgers.delete',
        'cost_categories.delete',
        'cost_centres.delete',
        'voucher_types.delete',
        'tds_configuration.delete',
        'service_charges_others.delete',
        'budgets.delete',
        'vouchers.delete',
      ],
      approve: ['vouchers.approve', 'credit_limits.override', 'banking.unmatch'],
      export_import_print: [
        'ledgers.export',
        'banking.import_statement',
        'vouchers.print',
        'reports.export',
        'reports.print',
      ],
    },
  },
  {
    id: 'inventory_management',
    name: 'Inventory Management',
    description: 'Stock items, warehouses, batches, stock valuation & inventory movements',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['inventory_management.read'],
      create: ['inventory_management.create'],
      edit: ['inventory_management.update'],
      delete: ['inventory_management.delete'],
      approve: ['inventory_management.approve'],
      export_import_print: [
        'inventory_management.import',
        'inventory_management.export',
        'inventory_management.print',
      ],
    },
  },
  {
    id: 'purchasing',
    name: 'Purchasing',
    description: 'Purchase requisitions, RFQs, purchase orders, GRN & supplier procurement',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['purchasing.read'],
      create: ['purchasing.create'],
      edit: ['purchasing.update'],
      delete: ['purchasing.delete'],
      approve: ['purchasing.approve'],
      export_import_print: ['purchasing.export', 'purchasing.print'],
    },
  },
  {
    id: 'sales_distribution',
    name: 'Sales And Distribution',
    description: 'Quotations, sales orders, dispatch notes, delivery challans & distribution',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['sales_distribution.read'],
      create: ['sales_distribution.create'],
      edit: ['sales_distribution.update'],
      delete: ['sales_distribution.delete'],
      approve: ['sales_distribution.approve'],
      export_import_print: ['sales_distribution.export', 'sales_distribution.print'],
    },
  },
  {
    id: 'production_management',
    name: 'Production Management',
    description: 'Bill of Materials, work orders, production schedules & shop-floor tracking',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['production_management.read'],
      create: ['production_management.create'],
      edit: ['production_management.update'],
      delete: ['production_management.delete'],
      approve: ['production_management.approve'],
      export_import_print: ['production_management.export', 'production_management.print'],
    },
  },
  {
    id: 'hr_payroll',
    name: 'HR And Payroll',
    description: 'Employee attendance, leave management, payroll processing & statutory filings',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['hr_payroll.read'],
      create: ['hr_payroll.create'],
      edit: ['hr_payroll.update'],
      delete: ['hr_payroll.delete'],
      approve: ['hr_payroll.approve'],
      export_import_print: ['hr_payroll.import', 'hr_payroll.export', 'hr_payroll.print'],
    },
  },
  {
    id: 'mis_reports_group',
    name: 'MIS & Reports',
    description: 'Executive MIS workspace, KPI analytics & management pack reports',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['mis.read', 'mis_reports.read'],
      create: [],
      edit: [],
      delete: [],
      approve: [],
      export_import_print: ['mis.export', 'mis.print', 'mis_reports.export', 'mis_reports.print'],
    },
  },
  {
    id: 'crm',
    name: 'CRM',
    description: 'Customer relationship pipeline, lead stages & opportunity tracking',
    category: 'Planned Modules',
    comingSoon: true,
    actionBuckets: {
      view: ['crm.read'],
      create: ['crm.create'],
      edit: ['crm.update'],
      delete: ['crm.delete'],
      approve: [],
      export_import_print: ['crm.import', 'crm.export'],
    },
  },
  {
    id: 'company_branch_management',
    name: 'Company & Branch Management',
    description: 'Company profile settings and operational branch administration',
    category: 'Administration',
    comingSoon: false,
    actionBuckets: {
      view: ['companies.read', 'branches.read'],
      create: ['branches.create'],
      edit: ['companies.update', 'branches.update', 'branches.manage'],
      delete: ['branches.delete'],
      approve: [],
      export_import_print: [],
    },
  },
  {
    id: 'users',
    name: 'User Management',
    description: 'User directory, credentials, status control & company branch access',
    category: 'Administration',
    comingSoon: false,
    actionBuckets: {
      view: ['users.read'],
      create: ['users.create'],
      edit: ['users.update'],
      delete: ['users.disable'],
      approve: [],
      export_import_print: [],
    },
  },
  {
    id: 'roles',
    name: 'Role & Permission Management',
    description: 'Role creation, duplication & company-isolated module access control',
    category: 'Administration',
    comingSoon: false,
    actionBuckets: {
      view: ['roles.read'],
      create: ['roles.create'],
      edit: ['roles.update'],
      delete: ['roles.delete'],
      approve: [],
      export_import_print: [],
    },
  },
];

/**
 * Returns true if the high-level module is enabled for the company & global settings.
 */
export function isHighLevelModuleEnabled(highLevelId, company = null, systemSettings = null) {
  if (highLevelId === 'mis_reports_group') {
    return (
      isModuleEnabledForCompany('mis', company, systemSettings) ||
      isModuleEnabledForCompany('mis_reports', company, systemSettings)
    );
  }
  if (highLevelId === 'company_branch_management' || highLevelId === 'users' || highLevelId === 'roles') {
    const restricted = new Set(
      systemSettings?.security?.companyAdminRestrictedModules || ['groups', 'system_settings']
    );
    if (highLevelId === 'users' && restricted.has('users')) return false;
    if (highLevelId === 'roles' && restricted.has('roles')) return false;
    return true;
  }
  return isModuleEnabledForCompany(highLevelId, company, systemSettings);
}

/**
 * Returns the 11 high-level ERP modules filtered by company enabledModules, ceilings, and actor permissions.
 */
export function getHighLevelPermissionsRegistryPayload(context = null) {
  const filterByContext = !!context;
  const isSuperAdmin = !!context?.isSuperAdmin;
  const userPermSet = new Set(context?.userPermissions || []);
  const company = context?.company || null;
  const systemSettings = context?.systemSettings || null;
  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  const filterBucket = (rawPerms = []) => {
    return rawPerms.filter((perm) => {
      if (!filterByContext || isSuperAdmin) return true;
      if (SUPER_ADMIN_ONLY_PERMISSIONS.includes(perm)) return false;
      if (ceilingSet && !ceilingSet.has(perm)) return false;
      if (userPermSet.size > 0 && !userPermSet.has(perm)) return false;
      return true;
    });
  };

  return HIGH_LEVEL_ERP_MODULES.reduce((acc, mod) => {
    if (filterByContext && !isSuperAdmin) {
      if (!isHighLevelModuleEnabled(mod.id, company, systemSettings)) {
        return acc;
      }
    }

    const actionBuckets = {};
    const allModulePerms = [];

    for (const [bucketKey, perms] of Object.entries(mod.actionBuckets)) {
      const eligible = filterBucket(perms);
      actionBuckets[bucketKey] = eligible;
      eligible.forEach((p) => {
        if (!allModulePerms.includes(p)) allModulePerms.push(p);
      });
    }

    if (filterByContext && !isSuperAdmin && allModulePerms.length === 0) {
      return acc;
    }

    acc.push({
      id: mod.id,
      name: mod.name,
      description: mod.description,
      category: mod.category,
      comingSoon: Boolean(mod.comingSoon),
      actionBuckets,
      allPermissions: allModulePerms,
    });
    return acc;
  }, []);
}

/**
 * Expands high-level moduleAssignments array ([{ moduleId, mode, actions }]) into concrete backend permission keys,
 * enforcing module enablement, permission ceilings, and actor permissions.
 */
export function resolveModuleAssignmentsToPermissions(moduleAssignments = [], context = null) {
  const registry = getHighLevelPermissionsRegistryPayload(context);
  const byId = new Map(registry.map((m) => [m.id, m]));
  const result = new Set();

  for (const item of moduleAssignments) {
    if (!item || !item.moduleId) continue;
    const mod = byId.get(item.moduleId);
    if (!mod) continue;

    const mode = item.mode || 'custom';
    if (mode === 'none') continue;
    if (mode === 'full') {
      mod.allPermissions.forEach((p) => result.add(p));
      continue;
    }
    if (mode === 'read_only') {
      (mod.actionBuckets.view || []).forEach((p) => result.add(p));
      continue;
    }

    const requestedActions = Array.isArray(item.actions) ? item.actions : [];
    for (const bucketKey of requestedActions) {
      (mod.actionBuckets[bucketKey] || []).forEach((p) => result.add(p));
    }
  }

  return Array.from(result);
}

/**
 * Returns the module registry with full metadata, action keys, and combined manage action.
 * Optionally filters modules & actions based on user role, company enabledModules, ceilings, and system security settings.
 */
export function getPermissionsRegistryPayload(context = null) {
  const filterByContext = !!context;
  const isSuperAdmin = !!context?.isSuperAdmin;
  const userPermSet = new Set(context?.userPermissions || []);
  const company = context?.company || null;
  const systemSettings = context?.systemSettings || null;
  const restrictedModules = new Set(
    systemSettings?.security?.companyAdminRestrictedModules || ['groups', 'system_settings']
  );

  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  return ERP_MODULES.reduce((acc, mod) => {
    if (filterByContext && !isSuperAdmin) {
      if (SUPER_ADMIN_ONLY_MODULES.includes(mod.id)) return acc;
      if (restrictedModules.has(mod.id) && mod.id !== 'companies') return acc;
      if (!isModuleEnabledForCompany(mod.id, company, systemSettings)) return acc;
    }

    const mappedActions = (mod.actions || [])
      .map((act) => ({
        key: act.key,
        actionType: act.actionType || act.key,
        permissionKey: `${mod.id}.${act.key}`,
        name: act.name,
        description: act.description,
      }))
      .filter((act) => {
        if (!filterByContext || isSuperAdmin) return true;
        if (SUPER_ADMIN_ONLY_PERMISSIONS.includes(act.permissionKey)) return false;
        if (ceilingSet && !ceilingSet.has(act.permissionKey)) return false;
        if (userPermSet.size > 0 && !userPermSet.has(act.permissionKey)) return false;
        return true;
      });

    if (filterByContext && !isSuperAdmin && mappedActions.length === 0) {
      return acc;
    }

    acc.push({
      id: mod.id,
      name: mod.name,
      description: mod.description,
      category: mod.category,
      comingSoon: Boolean(mod.comingSoon),
      superAdminOnly: Boolean(mod.superAdminOnly || SUPER_ADMIN_ONLY_MODULES.includes(mod.id)),
      managePermission: `${mod.id}.manage`,
      excludeFromCustomRoles: CUSTOM_ROLE_EXCLUDED_MODULES.includes(mod.id),
      actions: mappedActions,
    });
    return acc;
  }, []);
}

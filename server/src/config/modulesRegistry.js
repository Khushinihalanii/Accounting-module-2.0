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
export const CUSTOM_ROLE_EXCLUDED_MODULES = ['users', 'roles'];

/**
 * Returns the module registry with full metadata, action keys, and combined manage action.
 */
export function getPermissionsRegistryPayload() {
  return ERP_MODULES.map((mod) => ({
    id: mod.id,
    name: mod.name,
    description: mod.description,
    category: mod.category,
    managePermission: `${mod.id}.manage`,
    excludeFromCustomRoles: CUSTOM_ROLE_EXCLUDED_MODULES.includes(mod.id),
    actions: mod.actions.map((act) => ({
      key: act.key,
      actionType: act.actionType || act.key,
      permissionKey: `${mod.id}.${act.key}`,
      name: act.name,
      description: act.description,
    })),
  }));
}

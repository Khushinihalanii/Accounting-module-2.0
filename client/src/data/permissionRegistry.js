/**
 * Extensible Security Permission Registry for FIDS Accounting ERP.
 * Maps real backend permission identifiers to user-friendly modules and action categories.
 */

export const PERMISSION_MODULES = [
  {
    id: 'dashboard',
    name: 'Dashboard & Overview',
    description: 'System overview, summary analytics, and cross-company dashboards',
    permissions: [
      { id: 'reports.read', name: 'View Dashboard Analytics', action: 'View', description: 'Access financial summaries and statistical charts' },
      { id: 'companies.read', name: 'View Company Dashboard', action: 'View', description: 'View selected company status and recent entry alerts' },
    ],
  },
  {
    id: 'companies',
    name: 'Company Management',
    description: 'Statutory company profiles, financial years, currency, and book settings',
    permissions: [
      { id: 'companies.read', name: 'View Companies', action: 'View', description: 'View company profiles and legal information' },
      { id: 'companies.create', name: 'Create Companies', action: 'Create', description: 'Register new legal accounting entities' },
      { id: 'companies.update', name: 'Edit Companies', action: 'Edit', description: 'Update statutory information and configuration' },
      { id: 'companies.archive', name: 'Archive Companies', action: 'Archive', description: 'Decommission or restore company records' },
    ],
  },
  {
    id: 'group_companies',
    name: 'Group Companies',
    description: 'Corporate parent-child holding groupings and multi-company consolidation',
    permissions: [
      { id: 'groups.manage', name: 'Manage Group Companies', action: 'Manage', description: 'Configure corporate groups and assign subsidiaries' },
    ],
  },
  {
    id: 'branches',
    name: 'Branch Management',
    description: 'Multi-branch operations, GSTIN units, and regional branches',
    permissions: [
      { id: 'branches.manage', name: 'Manage Branches', action: 'Manage', description: 'Create and administer operational branch offices' },
    ],
  },
  {
    id: 'accounting_groups',
    name: 'Accounting Groups (Chart of Accounts)',
    description: 'Hierarchical 28 Tally-standard groups and custom accounting sub-structures',
    permissions: [
      { id: 'accounting_groups.read', name: 'View Accounting Groups', action: 'View', description: 'Inspect chart of accounts and group hierarchies' },
      { id: 'accounting_groups.create', name: 'Create Accounting Groups', action: 'Create', description: 'Add custom subgroups under parent groups' },
      { id: 'accounting_groups.update', name: 'Edit Accounting Groups', action: 'Edit', description: 'Modify subgroup titles and parent relationships' },
      { id: 'accounting_groups.delete', name: 'Delete Accounting Groups', action: 'Delete', description: 'Remove unused custom accounting subgroups' },
    ],
  },
  {
    id: 'ledgers',
    name: 'Ledgers & Accounts',
    description: 'General ledger master accounts, debtors, creditors, bank, cash, and tax heads',
    permissions: [
      { id: 'ledgers.read', name: 'View Ledgers', action: 'View', description: 'Browse ledger books, opening balances, and contact data' },
      { id: 'ledgers.create', name: 'Create Ledgers', action: 'Create', description: 'Add new ledger accounts under parent groups' },
      { id: 'ledgers.update', name: 'Edit Ledgers', action: 'Edit', description: 'Alter ledger settings, nature, and opening figures' },
      { id: 'ledgers.delete', name: 'Delete Ledgers', action: 'Delete', description: 'Delete custom ledgers with no historical transactions' },
    ],
  },
  {
    id: 'cost_categories',
    name: 'Cost Categories',
    description: 'Cost categories for multi-dimensional revenue and expenditure classification',
    permissions: [
      { id: 'cost_categories.read', name: 'View Cost Categories', action: 'View', description: 'Browse and inspect cost categories' },
      { id: 'cost_categories.create', name: 'Create Cost Categories', action: 'Create', description: 'Add new cost categories' },
      { id: 'cost_categories.update', name: 'Edit Cost Categories', action: 'Edit', description: 'Alter cost category details and status' },
      { id: 'cost_categories.delete', name: 'Delete Cost Categories', action: 'Delete', description: 'Remove unused cost categories' },
    ],
  },
  {
    id: 'cost_centres',
    name: 'Cost Centres',
    description: 'Hierarchical cost centres for departmental, project, and unit expenditure tracking',
    permissions: [
      { id: 'cost_centres.read', name: 'View Cost Centres', action: 'View', description: 'Browse cost centres and parent-child hierarchies' },
      { id: 'cost_centres.create', name: 'Create Cost Centres', action: 'Create', description: 'Create new cost centres under cost categories' },
      { id: 'cost_centres.update', name: 'Edit Cost Centres', action: 'Edit', description: 'Alter cost centre details and relationships' },
      { id: 'cost_centres.delete', name: 'Delete Cost Centres', action: 'Delete', description: 'Remove eligible cost centres' },
    ],
  },
  {
    id: 'voucher_types',
    name: 'Voucher Types Management',
    description: 'Core 18 Tally voucher types, automated numbering schemes, and custom types',
    permissions: [
      { id: 'voucher_types.read', name: 'View Voucher Types', action: 'View', description: 'View predefined and user-created voucher categories' },
      { id: 'voucher_types.create', name: 'Create Voucher Types', action: 'Create', description: 'Define custom series and specialized voucher classes' },
      { id: 'voucher_types.update', name: 'Edit Voucher Types', action: 'Edit', description: 'Alter numbering formats, prefixes, and print titles' },
      { id: 'voucher_types.delete', name: 'Delete Voucher Types', action: 'Delete', description: 'Remove eligible custom voucher types' },
    ],
  },
  {
    id: 'vouchers',
    name: 'Vouchers & Financial Transactions',
    description: 'Accounting vouchers (Payment, Receipt, Journal, Contra, Sales, Purchase)',
    permissions: [
      { id: 'vouchers.read', name: 'View Vouchers', action: 'View', description: 'Inspect voucher entries, dates, amounts, and narrations' },
      { id: 'vouchers.create', name: 'Post Vouchers', action: 'Post', description: 'Create and post financial accounting vouchers' },
      { id: 'vouchers.update', name: 'Edit Vouchers', action: 'Edit', description: 'Modify unposted or adjustable voucher entries' },
      { id: 'vouchers.delete', name: 'Cancel Vouchers', action: 'Cancel', description: 'Cancel or delete accounting voucher records' },
      { id: 'transactions.read', name: 'View Journal Transactions', action: 'View', description: 'Read double-entry debit/credit ledger audit streams' },
      { id: 'transactions.create', name: 'Record Transactions', action: 'Create', description: 'Direct posting into double-entry ledger stream' },
      { id: 'transactions.update', name: 'Adjust Transactions', action: 'Edit', description: 'Perform authorized financial balance adjustments' },
    ],
  },
  {
    id: 'reports',
    name: 'Reports & Statements',
    description: 'Balance Sheet, Profit & Loss, Trial Balance, Cash Flow, and Day Book',
    permissions: [
      { id: 'reports.read', name: 'View Financial Reports', action: 'View', description: 'Generate and view accounting balance statements' },
    ],
  },
  {
    id: 'users',
    name: 'User Management',
    description: 'User authentication credentials, status controls, and company access assignment',
    permissions: [
      { id: 'users.read', name: 'View Users', action: 'View', description: 'Browse user directory and access profiles' },
      { id: 'users.create', name: 'Create Users', action: 'Create', description: 'Provision new employee user credentials' },
      { id: 'users.update', name: 'Edit Users', action: 'Edit', description: 'Update employee roles and authorized companies' },
      { id: 'users.disable', name: 'Disable / Activate Users', action: 'Manage', description: 'Enable or suspend user access to ERP' },
    ],
  },
  {
    id: 'roles',
    name: 'Role & Permission Management',
    description: 'Role-based access control, security profiles, and custom permission matrices',
    permissions: [
      { id: 'roles.read', name: 'View Roles', action: 'View', description: 'Inspect role profiles and granted permissions' },
      { id: 'roles.create', name: 'Create Custom Roles', action: 'Create', description: 'Build and configure custom access roles' },
      { id: 'roles.update', name: 'Edit Roles', action: 'Edit', description: 'Modify custom role permissions and assign staff' },
      { id: 'roles.delete', name: 'Delete Custom Roles', action: 'Delete', description: 'Permanently remove unassigned custom roles' },
    ],
  },
];

// Sensitive administrative modules excluded from custom role permission selection
export const CUSTOM_ROLE_EXCLUDED_MODULES = ['users', 'roles'];

// Helper to get total permission count in registry
export const ALL_REGISTERED_PERMISSIONS = Array.from(
  new Set(PERMISSION_MODULES.flatMap((m) => m.permissions.map((p) => p.id)))
);

// Helper to get total permissions eligible for custom roles
export const CUSTOM_ROLE_SELECTABLE_PERMISSIONS = Array.from(
  new Set(
    PERMISSION_MODULES
      .filter((m) => !CUSTOM_ROLE_EXCLUDED_MODULES.includes(m.id))
      .flatMap((m) => m.permissions.map((p) => p.id))
  )
);

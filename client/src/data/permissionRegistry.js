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
    description: 'Hierarchical standard accounting groups and custom sub-structures',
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
    description: 'Standard voucher types, automated numbering schemes, and custom types',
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
  {
    id: 'breeder',
    name: 'MPWPCL Breeder Module',
    description: 'Singleton Breeder Unit, Breeds, Sheds, Flock Lifecycle, Production, Store & Costing',
    permissions: [
      { id: 'breeder_masters.read', name: 'View Breeder Unit & Breeds', action: 'View', description: 'Inspect singleton Breeder Unit and Breed masters' },
      { id: 'breeder_masters.create', name: 'Create Breeds', action: 'Create', description: 'Register new poultry breed standards' },
      { id: 'breeder_masters.update', name: 'Edit Breeder Unit & Breeds', action: 'Edit', description: 'Configure singleton Breeder Unit and edit breeds' },
      { id: 'breeder_masters.delete', name: 'Delete Breeds', action: 'Delete', description: 'Remove unused breed masters' },
      { id: 'breeder_sheds.read', name: 'View Breeder-Shed Master', action: 'View', description: 'Inspect Breeder-Shed Master records and capacities' },
      { id: 'breeder_sheds.create', name: 'Create Breeder-Shed Master', action: 'Create', description: 'Add sheds in Breeder-Shed Master' },
      { id: 'breeder_sheds.update', name: 'Edit Breeder-Shed Master', action: 'Edit', description: 'Edit shed specifications and safe-deactivate sheds' },
      { id: 'breeder_sheds.delete', name: 'Delete Breeder-Shed Master', action: 'Delete', description: 'Remove unreferenced sheds' },
      { id: 'breeder_flocks.read', name: 'View Flocks', action: 'View', description: 'Inspect breeder flocks and batch balances' },
      { id: 'breeder_flocks.create', name: 'Create Flocks', action: 'Create', description: 'Register new breeder flocks' },
      { id: 'breeder_flocks.update', name: 'Edit Flocks', action: 'Edit', description: 'Update flocks and record shed housings/transfers' },
      { id: 'breeder_flocks.approve', name: 'Close Flocks', action: 'Approve', description: 'Close depleted breeder flocks' },
      { id: 'breeder_flocks.delete', name: 'Delete Flocks', action: 'Delete', description: 'Delete unused draft flocks' },
      { id: 'breeder_production.read', name: 'View Daily Shed Logs', action: 'View', description: 'View daily mortality, feed, water, and climate logs' },
      { id: 'breeder_production.create', name: 'Create Daily Shed Logs', action: 'Create', description: 'Enter daily shed performance logs' },
      { id: 'breeder_production.approve', name: 'Approve Daily Shed Logs', action: 'Approve', description: 'Post daily production logs' },
      { id: 'breeder_egg_grading.read', name: 'View Egg Grading', action: 'View', description: 'View daily egg collections and grade breakdowns' },
      { id: 'breeder_egg_grading.create', name: 'Record Egg Collections', action: 'Create', description: 'Enter egg grading batches' },
      { id: 'breeder_egg_grading.approve', name: 'Approve Egg Grading', action: 'Approve', description: 'Post egg batches to cold store' },
      { id: 'breeder_vaccination.read', name: 'View Vaccinations', action: 'View', description: 'View flock vaccination schedules' },
      { id: 'breeder_vaccination.create', name: 'Schedule Vaccinations', action: 'Create', description: 'Create flock vaccination schedules' },
      { id: 'breeder_vaccination.approve', name: 'Complete Vaccinations', action: 'Approve', description: 'Complete vaccination & issue medical stock' },
      { id: 'breeder_procurement.read', name: 'View Procurement', action: 'View', description: 'View breeder indents, contracts, POs, weighments, QC' },
      { id: 'breeder_procurement.create', name: 'Create Procurement Docs', action: 'Create', description: 'Create indents, POs, weighments, QC' },
      { id: 'breeder_procurement.approve', name: 'Approve Procurement', action: 'Approve', description: 'Approve POs, QC release, and GRNs' },
      { id: 'breeder_inventory.read', name: 'View Breeder Inventory', action: 'View', description: 'View breeder store lots and FEFO alerts' },
      { id: 'breeder_inventory.create', name: 'Create Store Transfers', action: 'Create', description: 'Transfer stock across breeder stores' },
      { id: 'breeder_inventory.approve', name: 'Quarantine / Approve Stock', action: 'Approve', description: 'Quarantine/release lots and approve audits' },
      { id: 'breeder_dispatch.read', name: 'View Dispatches', action: 'View', description: 'View egg and culled bird dispatches' },
      { id: 'breeder_dispatch.create', name: 'Create Dispatches', action: 'Create', description: 'Prepare egg and bird delivery challans' },
      { id: 'breeder_dispatch.approve', name: 'Issue Dispatches', action: 'Approve', description: 'Approve and issue dispatches' },
      { id: 'breeder_costing.read', name: 'View Flock Costing', action: 'View', description: 'View cost per hatching egg and batch profitability' },
      { id: 'breeder_costing.approve', name: 'Post Costing JVs', action: 'Approve', description: 'Approve costing & write-off journals' },
      { id: 'breeder_reports.read', name: 'View Breeder Reports', action: 'View', description: 'View Breeder KPIs and reports' },
    ],
  },
  {
    id: 'inventory_management',
    name: 'Inventory Management (Planned)',
    description: 'Stock items, warehouses, batches, stock transfers, and valuation',
    permissions: [
      { id: 'inventory_management.read', name: 'View Inventory', action: 'View', description: 'Access Inventory Management module' },
      { id: 'inventory_management.create', name: 'Create Inventory', action: 'Create', description: 'Create inventory entries' },
      { id: 'inventory_management.update', name: 'Edit Inventory', action: 'Edit', description: 'Modify inventory items' },
      { id: 'inventory_management.delete', name: 'Delete Inventory', action: 'Delete', description: 'Remove inventory entries' },
      { id: 'inventory_management.approve', name: 'Approve / Reject', action: 'Approve', description: 'Approve or reject stock adjustments' },
      { id: 'inventory_management.export', name: 'Export Inventory', action: 'Export', description: 'Export stock reports' },
      { id: 'inventory_management.print', name: 'Print Inventory', action: 'Print', description: 'Print stock slips' },
      { id: 'inventory_management.import', name: 'Import Inventory', action: 'Import', description: 'Import item masters' },
    ],
  },
  {
    id: 'purchasing',
    name: 'Purchasing (Planned)',
    description: 'Purchase requisitions, RFQs, POs, and GRNs',
    permissions: [
      { id: 'purchasing.read', name: 'View Purchasing', action: 'View', description: 'Access Purchasing module' },
      { id: 'purchasing.create', name: 'Create Purchasing', action: 'Create', description: 'Create purchase orders' },
      { id: 'purchasing.update', name: 'Edit Purchasing', action: 'Edit', description: 'Modify purchase orders' },
      { id: 'purchasing.delete', name: 'Delete Purchasing', action: 'Delete', description: 'Delete draft POs' },
      { id: 'purchasing.approve', name: 'Approve / Reject', action: 'Approve', description: 'Approve or reject POs' },
      { id: 'purchasing.export', name: 'Export Purchasing', action: 'Export', description: 'Export purchase registers' },
      { id: 'purchasing.print', name: 'Print Purchasing', action: 'Print', description: 'Print PO documents' },
    ],
  },
  {
    id: 'sales_distribution',
    name: 'Sales And Distribution (Planned)',
    description: 'Quotations, sales orders, dispatch notes, and delivery challans',
    permissions: [
      { id: 'sales_distribution.read', name: 'View Sales & Distribution', action: 'View', description: 'Access Sales And Distribution' },
      { id: 'sales_distribution.create', name: 'Create Sales Orders', action: 'Create', description: 'Create sales quotes & orders' },
      { id: 'sales_distribution.update', name: 'Edit Sales Orders', action: 'Edit', description: 'Edit pending orders' },
      { id: 'sales_distribution.delete', name: 'Delete Sales Orders', action: 'Delete', description: 'Delete draft orders' },
      { id: 'sales_distribution.approve', name: 'Approve / Reject', action: 'Approve', description: 'Approve or reject dispatches' },
      { id: 'sales_distribution.export', name: 'Export Sales', action: 'Export', description: 'Export order registers' },
      { id: 'sales_distribution.print', name: 'Print Sales Docs', action: 'Print', description: 'Print challans and quotes' },
    ],
  },
  {
    id: 'production_management',
    name: 'Production Management (Planned)',
    description: 'Bill of Materials, work orders, and production scheduling',
    permissions: [
      { id: 'production_management.read', name: 'View Production', action: 'View', description: 'Access Production Management' },
      { id: 'production_management.create', name: 'Create Work Orders', action: 'Create', description: 'Create BOMs and work orders' },
      { id: 'production_management.update', name: 'Edit Work Orders', action: 'Edit', description: 'Edit work orders' },
      { id: 'production_management.delete', name: 'Delete Work Orders', action: 'Delete', description: 'Delete draft work orders' },
      { id: 'production_management.approve', name: 'Approve / Reject', action: 'Approve', description: 'Approve production batches' },
      { id: 'production_management.export', name: 'Export Production', action: 'Export', description: 'Export yield logs' },
      { id: 'production_management.print', name: 'Print Job Cards', action: 'Print', description: 'Print job cards' },
    ],
  },
  {
    id: 'hr_payroll',
    name: 'HR And Payroll (Planned)',
    description: 'Attendance, leave management, payroll runs, and filings',
    permissions: [
      { id: 'hr_payroll.read', name: 'View HR & Payroll', action: 'View', description: 'Access HR And Payroll module' },
      { id: 'hr_payroll.create', name: 'Create Payroll', action: 'Create', description: 'Create payroll batches' },
      { id: 'hr_payroll.update', name: 'Edit Payroll', action: 'Edit', description: 'Update pay structures' },
      { id: 'hr_payroll.delete', name: 'Delete Payroll', action: 'Delete', description: 'Delete draft payroll runs' },
      { id: 'hr_payroll.approve', name: 'Approve / Reject', action: 'Approve', description: 'Approve payroll & leave' },
      { id: 'hr_payroll.export', name: 'Export Payroll', action: 'Export', description: 'Export salary sheets' },
      { id: 'hr_payroll.print', name: 'Print Payslips', action: 'Print', description: 'Print payslips' },
      { id: 'hr_payroll.import', name: 'Import Attendance', action: 'Import', description: 'Import attendance sheets' },
    ],
  },
  {
    id: 'mis',
    name: 'MIS (Planned)',
    description: 'Management Information System workspace',
    permissions: [
      { id: 'mis.read', name: 'View MIS', action: 'View', description: 'Access MIS dashboard' },
      { id: 'mis.export', name: 'Export MIS', action: 'Export', description: 'Export MIS briefs' },
      { id: 'mis.print', name: 'Print MIS', action: 'Print', description: 'Print MIS summaries' },
    ],
  },
  {
    id: 'mis_reports',
    name: 'MIS Reports (Planned)',
    description: 'Executive MIS intelligence and management pack reports',
    permissions: [
      { id: 'mis_reports.read', name: 'View MIS Reports', action: 'View', description: 'Access MIS Reports' },
      { id: 'mis_reports.export', name: 'Export MIS Reports', action: 'Export', description: 'Export MIS reports' },
      { id: 'mis_reports.print', name: 'Print MIS Reports', action: 'Print', description: 'Print MIS reports' },
    ],
  },
  {
    id: 'crm',
    name: 'CRM (Planned)',
    description: 'Customer relationship pipeline configuration & leads',
    permissions: [
      { id: 'crm.read', name: 'View CRM', action: 'View', description: 'Access CRM pipeline' },
      { id: 'crm.create', name: 'Create CRM Records', action: 'Create', description: 'Create CRM leads' },
      { id: 'crm.update', name: 'Edit CRM Records', action: 'Edit', description: 'Update CRM records' },
      { id: 'crm.delete', name: 'Delete CRM Records', action: 'Delete', description: 'Delete CRM entries' },
      { id: 'crm.export', name: 'Export CRM', action: 'Export', description: 'Export CRM data' },
      { id: 'crm.import', name: 'Import CRM', action: 'Import', description: 'Import CRM leads' },
    ],
  },
  {
    id: 'system_settings',
    name: 'System Settings / ERP Configuration',
    description: 'Global ERP branding, themes, layout, and company policies (Super Admin Only)',
    permissions: [
      { id: 'system_settings.read', name: 'View System Settings', action: 'View', description: 'View global ERP settings' },
      { id: 'system_settings.update', name: 'Modify System Settings', action: 'Edit', description: 'Modify global ERP settings' },
    ],
  },
];

// Sensitive administrative modules excluded from custom role permission selection
export const CUSTOM_ROLE_EXCLUDED_MODULES = ['system_settings'];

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

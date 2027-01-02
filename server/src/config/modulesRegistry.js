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
      { key: 'close_fy', actionType: 'close_fy', name: 'Close Financial Year', description: 'Lock books and close financial year periods (High Risk)' },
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
      { key: 'import', actionType: 'import', name: 'Import Accounts', description: 'Bulk import Chart of Accounts and party masters' },
      { key: 'manage_settings', actionType: 'manage_settings', name: 'Manage Master Settings', description: 'Configure party tax, TDS, and branch mapping settings' },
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
      { key: 'approve', actionType: 'approve', name: 'Approve Budgets', description: 'Approve final budget revisions' },
      { key: 'export', actionType: 'export', name: 'Export Budgets', description: 'Export budget vs actual schedules' },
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
      { key: 'post', actionType: 'post', name: 'Post Interest Vouchers', description: 'Generate accounting vouchers for calculated interest' },
      { key: 'reverse', actionType: 'reverse', name: 'Reverse Interest Posting', description: 'Reverse posted interest calculation vouchers' },
    ],
  },
  {
    id: 'credit_limits',
    name: 'Credit Limits & Outstanding Management',
    description: 'TallyPrime-inspired party credit limits, bill-wise receivables & payables outstanding tracking, ageing analysis, and limit override audits',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Outstanding & Credit Limits', description: 'Inspect receivables, payables, ageing, and credit limit reports' },
      { key: 'manage', actionType: 'manage_settings', name: 'Configure Credit Limits', description: 'Configure ledger credit limits, periods, and enforcement rules' },
      { key: 'override', actionType: 'approve', name: 'Override Credit Limits', description: 'Authorize and override credit limits when posting vouchers' },
      { key: 'approve', actionType: 'approve', name: 'Approve Credit Limit Changes', description: 'Approve credit limit increase or override requests' },
      { key: 'reject', actionType: 'reject', name: 'Reject Credit Limit Overrides', description: 'Reject party credit limit override requests' },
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
      { key: 'unmatch', actionType: 'reverse', name: 'Unmatch / Reverse Reconciliation', description: 'Revert reconciled status and unmatch bank entries with audit trail' },
      { key: 'import_statement', actionType: 'import', name: 'Import Bank Statements', description: 'Upload and map CSV bank statements' },
      { key: 'export', actionType: 'export', name: 'Export BRS', description: 'Export bank reconciliation statements' },
      { key: 'print', actionType: 'print', name: 'Print Bank Books', description: 'Print bank book and BRS reports' },
    ],
  },
{
    id: 'vouchers',
    name: 'Voucher Management',
    description: 'Accounting vouchers (Payment, Receipt, Journal, Contra, Sales, Purchase)',
    category: 'Transactions',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Vouchers', description: 'Inspect voucher entries, dates, amounts, and narrations' },
      { key: 'create', actionType: 'create', name: 'Create Vouchers & Invoices', description: 'Create draft vouchers, invoices, receipts, and payments' },
      { key: 'update', actionType: 'edit', name: 'Edit Vouchers', description: 'Modify draft or adjustable voucher entries' },
      { key: 'post', actionType: 'post', name: 'Post Vouchers', description: 'Post vouchers and invoices into general ledger books' },
      { key: 'delete', actionType: 'delete', name: 'Delete Vouchers', description: 'Permanently delete draft or eligible voucher records' },
      { key: 'cancel', actionType: 'cancel', name: 'Cancel Vouchers', description: 'Cancel posted vouchers with audit log' },
      { key: 'reverse', actionType: 'reverse', name: 'Reverse Vouchers', description: 'Reverse posted vouchers and bill allocations' },
      { key: 'approve', actionType: 'approve', name: 'Approve Vouchers', description: 'Approve draft or pending vouchers for formal posting' },
      { key: 'reject', actionType: 'reject', name: 'Reject Vouchers', description: 'Reject pending or submitted vouchers' },
      { key: 'export', actionType: 'export', name: 'Export Vouchers', description: 'Export voucher registers and invoice data' },
      { key: 'print', actionType: 'print', name: 'Print / Download Vouchers', description: 'Generate and print official accounting voucher & invoice PDFs' },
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
      { key: 'download', actionType: 'download', name: 'Download Report PDFs', description: 'Download formal PDF statements and tax reports' },
      { key: 'print', actionType: 'print', name: 'Print Reports', description: 'Print formal audit reports and financial summaries' },
    ],
  },
  {
    id: 'bill_allocations',
    name: 'Manual Bill Allocation & Hold',
    description: 'Bill-by-bill knock-off allocation, payment hold/release, and allocation reversal',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Bill Allocations', description: 'Inspect pending party bills and allocation history' },
      { key: 'allocate', actionType: 'create', name: 'Allocate Bills', description: 'Perform manual bill-by-bill settlement allocations' },
      { key: 'hold', actionType: 'edit', name: 'Hold / Release Bills', description: 'Place or release payment holds on overdue bills' },
      { key: 'revert', actionType: 'reverse', name: 'Revert Allocations', description: 'Reverse settled bill allocations with audit trail' },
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
  // MPWPCL Breeder Module Sub-Modules
  {
    id: 'breeder_masters',
    name: 'Breeder Unit & Breed Masters',
    description: 'Singleton Breeder Unit setup, godown/ledger mappings, and Breed genetic standards',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Breeder Masters', description: 'Inspect singleton Breeder Unit configuration and breed standards' },
      { key: 'create', actionType: 'create', name: 'Create Breeds', description: 'Create breeder breed masters and weekly standards' },
      { key: 'update', actionType: 'edit', name: 'Update Breeder Unit & Breeds', description: 'Modify singleton Breeder Unit configuration and breed standards' },
      { key: 'delete', actionType: 'delete', name: 'Delete Breeds', description: 'Deactivate or remove unused breed masters' },
    ],
  },
  {
    id: 'breeder_sheds',
    name: 'Breeder-Shed Master',
    description: 'Breeder-Shed Master configuration, housing type, bird capacity limits, and Branch linkage',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Sheds', description: 'Browse farm sheds, capacity, and environmental capabilities' },
      { key: 'create', actionType: 'create', name: 'Create Sheds', description: 'Register new farm sheds under the global Breeder Unit' },
      { key: 'update', actionType: 'edit', name: 'Edit Sheds', description: 'Modify shed capacity, type, and operational status' },
      { key: 'delete', actionType: 'delete', name: 'Delete Sheds', description: 'Delete unused shed masters' },
    ],
  },
  {
    id: 'breeder_flocks',
    name: 'Breeder Flock / Batch Management',
    description: 'Flock lifecycle tracking, Operational Batch linkage, male/female placement, and closure',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Flocks', description: 'Inspect active and closed breeder flocks and batch balances' },
      { key: 'create', actionType: 'create', name: 'Create Flocks', description: 'Register breeder flock batches linked to Operational Batches & Cost Centres' },
      { key: 'update', actionType: 'edit', name: 'Edit Flocks & Transfers', description: 'Modify flock details and record chick housing / shed transfers' },
      { key: 'approve', actionType: 'approve', name: 'Approve / Close Flocks', description: 'Close depleted flocks and finalize batch status' },
      { key: 'delete', actionType: 'delete', name: 'Delete Draft Flocks', description: 'Delete unused draft flock records' },
    ],
  },
  {
    id: 'breeder_production',
    name: 'Breeder Daily Shed Production',
    description: 'Daily mortality, culling, feed, water, and environmental monitoring logs',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Daily Logs', description: 'Inspect daily shed performance logs' },
      { key: 'create', actionType: 'create', name: 'Create Daily Logs', description: 'Enter daily mortality, feed, water, and temperature logs' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Logs', description: 'Modify draft daily logs before posting' },
      { key: 'approve', actionType: 'approve', name: 'Approve / Post Daily Logs', description: 'Approve and post daily production logs to Inventory & Accounting' },
    ],
  },
  {
    id: 'breeder_egg_grading',
    name: 'Breeder Egg Collection & Grading',
    description: 'Daily egg collection counts, hatching/commercial grading, and cold store entry',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Egg Collections', description: 'Inspect egg collection and grading logs' },
      { key: 'create', actionType: 'create', name: 'Record Egg Collections', description: 'Enter daily egg counts and grade distributions' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Collections', description: 'Modify draft egg collection logs' },
      { key: 'approve', actionType: 'approve', name: 'Approve / Post Egg Grading', description: 'Post graded eggs into Egg Storage stock lots' },
    ],
  },
  {
    id: 'breeder_vaccination',
    name: 'Breeder Vaccination & Medication',
    description: 'Flock vaccination scheduling, crew execution, and FEFO medical issue',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Vaccinations', description: 'Inspect vaccination schedules and administration logs' },
      { key: 'create', actionType: 'create', name: 'Schedule Vaccinations', description: 'Schedule and enter flock vaccination doses' },
      { key: 'update', actionType: 'edit', name: 'Edit Vaccination Schedules', description: 'Update planned schedules and medication records' },
      { key: 'approve', actionType: 'approve', name: 'Approve / Complete Vaccinations', description: 'Post completed vaccinations with medical stock issue' },
    ],
  },
  {
    id: 'breeder_procurement',
    name: 'Breeder Procurement',
    description: 'Purchase Indents, Rate Contracts, POs, Weighment, QC, and GRN matching',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Breeder Procurement', description: 'Inspect indents, contracts, POs, weighments, and QC slips' },
      { key: 'create', actionType: 'create', name: 'Create Procurement Docs', description: 'Create indents, POs, weighment, and QC inspections' },
      { key: 'update', actionType: 'edit', name: 'Edit Procurement Docs', description: 'Update draft indents, contracts, and POs' },
      { key: 'approve', actionType: 'approve', name: 'Approve PO / QC / GRN', description: 'Approve purchase orders, QC release, and GRN posting' },
    ],
  },
  {
    id: 'breeder_inventory',
    name: 'Breeder Inventory & FEFO Store',
    description: 'Raw material, feed, vaccine, and egg storage godowns, FEFO lots, and expiry alerts',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Breeder Inventory', description: 'Browse breeder store lots, FEFO balances, and expiry alerts' },
      { key: 'create', actionType: 'create', name: 'Create Store Transfers', description: 'Create breeder stock transfers and audits' },
      { key: 'update', actionType: 'edit', name: 'Update Store Lots', description: 'Update lot storage bins and audit details' },
      { key: 'approve', actionType: 'approve', name: 'Quarantine / Approve Stock', description: 'Approve stock adjustments, quarantine releases, and transfers' },
      { key: 'export', actionType: 'export', name: 'Export Breeder Stock', description: 'Export lot balances and expiry schedules' },
    ],
  },
  {
    id: 'breeder_dispatch',
    name: 'Breeder Egg & Bird Dispatch',
    description: 'Hatching egg dispatch (Hatchery-ready), commercial eggs, culled birds & challans',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Dispatches', description: 'Inspect breeder delivery challans and dispatch status' },
      { key: 'create', actionType: 'create', name: 'Create Dispatches', description: 'Prepare hatching/commercial egg & culled bird dispatches' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Dispatches', description: 'Update draft dispatch records before issue' },
      { key: 'approve', actionType: 'approve', name: 'Approve / Issue Dispatch', description: 'Confirm dispatch stock issue and invoice/challan posting' },
      { key: 'export', actionType: 'export', name: 'Export Dispatch Registers', description: 'Export dispatch & hatchery reconciliation logs' },
    ],
  },
  {
    id: 'breeder_costing',
    name: 'Breeder Flock Costing',
    description: 'Cost per hatching egg, feed cost per bird, mortality write-off & batch P&L',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Flock Costing', description: 'Inspect flock costing breakdowns and unit economics' },
      { key: 'approve', actionType: 'approve', name: 'Post Costing JVs', description: 'Approve and post costing & biological write-off journals' },
      { key: 'export', actionType: 'export', name: 'Export Costing Schedules', description: 'Export flock costing statements' },
    ],
  },
  {
    id: 'breeder_reports',
    name: 'Breeder Performance Reports',
    description: 'Flock livability, production curves, feed conversion, and KPI variance reports',
    category: 'Breeder Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Breeder Reports', description: 'Access Breeder KPI dashboards and analytical reports' },
      { key: 'export', actionType: 'export', name: 'Export Breeder Reports', description: 'Export breeder KPIs to Excel/CSV' },
      { key: 'print', actionType: 'print', name: 'Print Breeder Reports', description: 'Print daily/weekly flock performance reports' },
    ],
  },
  {
    id: 'fpo',
    name: 'FPO Management',
    description: 'Manage FPO profiles, statutory registrations, independent addresses, and active status',
    category: 'FPO Management',
    actions: [
      { key: 'read', actionType: 'view', name: 'View FPO Profiles', description: 'View FPO Master list and full profile details' },
      { key: 'create', actionType: 'create', name: 'Create FPO Profiles', description: 'Create new FPO Master records and upload FPO logos' },
      { key: 'update', actionType: 'edit', name: 'Edit FPO Profiles', description: 'Update FPO Master profile details and branding' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate / Delete FPOs', description: 'Toggle FPO Active / Inactive status safely' },
    ],
  },
  {
    id: 'fpo_branch_mapping',
    name: 'FPO Branch Mapping',
    description: 'Map ERP branches to FPO profiles, manage Primary Branch rules, and track mapping history',
    category: 'FPO Management',
    actions: [
      { key: 'read', actionType: 'view', name: 'View FPO Branch Mappings', description: 'View active/inactive FPO branch mappings and history' },
      { key: 'create', actionType: 'create', name: 'Create FPO Branch Mappings', description: 'Map active branches to active FPO profiles' },
      { key: 'update', actionType: 'edit', name: 'Edit Mappings & Set Primary', description: 'Update effective dates and switch Primary Branch' },
      { key: 'disable', actionType: 'delete', name: 'Disable FPO Branch Mappings', description: 'Soft-deactivate mappings while preserving history' },
    ],
  },
  {
    id: 'village',
    name: 'Village Mapping',
    description: 'Manage FPO Village Master, geographical hierarchy, FPO/Branch mapping history, and migration readiness',
    category: 'FPO Management',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Villages', description: 'View Village Master records and mapping history' },
      { key: 'create', actionType: 'create', name: 'Create Villages', description: 'Create new Village Master entries and import from Excel/CSV' },
      { key: 'update', actionType: 'edit', name: 'Edit & Reassign Villages', description: 'Update Village details and reassign FPO/Branch mappings' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate / Delete Villages', description: 'Soft-deactivate or reactivate Village Master records' },
    ],
  },
  {
    id: 'service_providers',
    name: 'Service Provider Profile',
    description: 'Service Provider profiles linked with FPO, SPO, Village Master, bank, nominee, and TDS settings',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Service Providers', description: 'View Service Provider profiles and dropdown options' },
      { key: 'create', actionType: 'create', name: 'Create Service Providers', description: 'Create new Service Provider profiles' },
      { key: 'update', actionType: 'edit', name: 'Edit Service Providers', description: 'Update existing Service Provider profiles and status' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate / Delete Service Providers', description: 'Toggle Service Provider Active / Inactive status' },
    ],
  },
  {
    id: 'sundry_debtors',
    name: 'Sundry Debtors Profile',
    description: 'Sundry Debtor profiles with statutory IDs, bank details, TDS configuration, General Ledger mapping, and bill allocation',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Sundry Debtors', description: 'View Sundry Debtor profiles and dropdown options' },
      { key: 'create', actionType: 'create', name: 'Create Sundry Debtors', description: 'Create new Sundry Debtor profiles' },
      { key: 'update', actionType: 'edit', name: 'Edit Sundry Debtors', description: 'Update existing Sundry Debtor profiles and status' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate / Delete Sundry Debtors', description: 'Toggle Sundry Debtor Active / Inactive status' },
    ],
  },
  {
    id: 'sundry_creditors',
    name: 'Sundry Creditor Profile',
    description: 'Sundry Creditor profiles with GST/MSME, statutory IDs, bank details, TDS configuration, General Ledger mapping, and bill allocation',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Sundry Creditors', description: 'View Sundry Creditor profiles and dropdown options' },
      { key: 'create', actionType: 'create', name: 'Create Sundry Creditors', description: 'Create new Sundry Creditor profiles' },
      { key: 'update', actionType: 'edit', name: 'Edit Sundry Creditors', description: 'Update existing Sundry Creditor profiles and status' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate / Delete Sundry Creditors', description: 'Toggle Sundry Creditor Active / Inactive status' },
    ],
  },
  {
    id: 'broiler_masters',
    name: 'Commercial Broiler Masters',
    description: 'Commercial Broiler Division SHG, Member/Didi, Member Shed, Supervisor Mapping, and Agreement masters',
    category: 'Commercial Broiler',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Broiler Masters', description: 'View Commercial Broiler master records and lookups' },
      { key: 'create', actionType: 'create', name: 'Create Broiler Masters', description: 'Create SHGs, Members, Member Sheds, Supervisor Mappings, and Agreements' },
      { key: 'update', actionType: 'edit', name: 'Edit Broiler Masters', description: 'Update Commercial Broiler master records' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate Broiler Masters', description: 'Soft toggle Active / Inactive status for Broiler masters' },
      { key: 'approve', actionType: 'approve', name: 'Approve Broiler Agreements', description: 'Approve or reject Commercial Broiler Member Agreements' },
    ],
  },
  {
    id: 'broiler_member_transfers',
    name: 'Commercial Broiler Member Transfers',
    description: 'Operational Member branch/FPO/village/supervisor transfer workflow with approvals and audit history',
    category: 'Commercial Broiler',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Member Transfers', description: 'View Member Transfer documents, options, and history' },
      { key: 'create', actionType: 'create', name: 'Create Member Transfer Drafts', description: 'Create draft Member Transfer requests' },
      { key: 'update', actionType: 'edit', name: 'Edit Member Transfer Drafts', description: 'Edit draft Member Transfer requests before submission' },
      { key: 'submit', actionType: 'submit', name: 'Submit Member Transfers', description: 'Submit draft transfers for approval' },
      { key: 'approve', actionType: 'approve', name: 'Approve Member Transfers', description: 'Approve and execute Member Transfers' },
      { key: 'reject', actionType: 'reject', name: 'Reject Member Transfers', description: 'Reject pending Member Transfers with reason' },
      { key: 'cancel', actionType: 'delete', name: 'Cancel Member Transfers', description: 'Cancel draft or pending Member Transfers' },
      { key: 'execute', actionType: 'approve', name: 'Execute Approved Transfers', description: 'Execute an approved Member Transfer transaction' },
    ],
  },
  {
    id: 'broiler_shed_maintenance',
    name: 'Commercial Broiler Member Shed Maintenance',
    description: 'Member shed maintenance & Square Feet Increase requests with maker-checker approval and capacity tracking',
    category: 'Commercial Broiler',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Shed Maintenance', description: 'View shed maintenance records, options, and history' },
      { key: 'create', actionType: 'create', name: 'Create Shed Maintenance', description: 'Create draft shed maintenance requests' },
      { key: 'update', actionType: 'edit', name: 'Edit Shed Maintenance', description: 'Edit draft shed maintenance requests before submission' },
      { key: 'approve', actionType: 'approve', name: 'Approve / Reject Shed Maintenance', description: 'Approve or reject pending shed maintenance requests' },
      { key: 'disable', actionType: 'delete', name: 'Disable Shed Maintenance', description: 'Disable draft shed maintenance requests' },
    ],
  },
  {
    id: 'suppliers',
    name: 'Supplier Profile (Vendor Master)',
    description: 'Supplier profiles, GST/MSME registrations, bank details, TDS settings, and GL/Stock mappings',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Suppliers', description: 'View Supplier Profile listing, details, and dropdown options' },
      { key: 'create', actionType: 'create', name: 'Create Suppliers', description: 'Create new Supplier Profile records' },
      { key: 'update', actionType: 'edit', name: 'Edit Suppliers', description: 'Update existing Supplier Profile records and status' },
      { key: 'delete', actionType: 'delete', name: 'Delete Suppliers', description: 'Delete eligible Supplier Profiles without dependencies' },
    ],
  },
  {
    id: 'buyers',
    name: 'Buyer Profile (Customer Master)',
    description: 'Buyer profiles, statutory IDs, bank details, FPO mapping, agreements, security cheques, TDS/TCS, and credit limit approval',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Buyers', description: 'View Buyer Profile listing and full details' },
      { key: 'create', actionType: 'create', name: 'Create Buyers', description: 'Create new Buyer Profile records' },
      { key: 'update', actionType: 'edit', name: 'Edit Buyers', description: 'Update existing Buyer Profile records' },
      { key: 'delete', actionType: 'delete', name: 'Delete Buyers', description: 'Delete eligible Buyer Profiles with no dependencies' },
      { key: 'approve_credit', actionType: 'approve', name: 'Approve Buyer Credit Limit', description: 'Approve or reject Buyer credit limit requests' },
    ],
  },
  {
    id: 'employees',
    name: 'Employee Master & Profiles',
    description: 'Employee profiles, statutory IDs (PAN, Aadhaar, UAN, PF, ESIC, DIN), bank, nominee, family details, and TDS settings',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Employees', description: 'View Employee Master directory and employee profile details' },
      { key: 'create', actionType: 'create', name: 'Create Employees', description: 'Create new employee records and auto-generate codes' },
      { key: 'update', actionType: 'edit', name: 'Edit Employees', description: 'Update employee profiles, bank, nominee, and status' },
      { key: 'delete', actionType: 'delete', name: 'Delete Employees', description: 'Delete eligible employee records without linked dependencies' },
    ],
  },
  {
    id: 'village_master',
    name: 'Village Master',
    description: 'Master record directory of villages mapped to geographic hierarchy and FPO profiles',
    category: 'Accounting Masters',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Villages', description: 'View Village Master directory and full details' },
      { key: 'create', actionType: 'create', name: 'Create Villages', description: 'Add new Village Master records' },
      { key: 'update', actionType: 'edit', name: 'Edit Villages', description: 'Update existing Village Master details' },
      { key: 'disable', actionType: 'delete', name: 'Activate / Deactivate / Delete Villages', description: 'Toggle Village Active / Inactive status safely' },
    ],
  },
  // MPWPCL Hatchery Module Sub-Modules
  {
    id: 'hatchery',
    name: 'Hatchery Overview & Dashboard',
    description: 'Hatchery branch KPIs, incubation status overview, and workspace entry',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Hatchery Dashboard', description: 'Access Hatchery workspace and branch dashboard analytics' },
    ],
  },
  {
    id: 'hatchery_masters',
    name: 'Hatchery Configuration & Masters',
    description: 'Branch hatchery configuration, Setter/Hatcher machines, and incubation settings master',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Hatchery Masters', description: 'Inspect hatchery branch config, machines, and incubation settings' },
      { key: 'create', actionType: 'create', name: 'Create Hatchery Masters', description: 'Create machines and incubation settings' },
      { key: 'update', actionType: 'edit', name: 'Edit Hatchery Masters', description: 'Update hatchery config, machine status, and incubation profiles' },
      { key: 'delete', actionType: 'delete', name: 'Delete Hatchery Masters', description: 'Deactivate or remove unused hatchery masters' },
    ],
  },
  {
    id: 'hatchery_inward',
    name: 'Hatching Egg Inward & Grading',
    description: 'Egg inward receiving from Breeder dispatches, egg grading, and fumigation records',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Egg Inward & Grading', description: 'Inspect hatching egg inward and grading/fumigation logs' },
      { key: 'create', actionType: 'create', name: 'Create Egg Inward & Grading', description: 'Record hatching egg inward and grading batches' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Inward & Grading', description: 'Modify draft egg inward and grading entries' },
      { key: 'approve', actionType: 'approve', name: 'Approve Egg Inward & Grading', description: 'Approve and finalize inward reconciliation and fumigation logs' },
      { key: 'delete', actionType: 'delete', name: 'Delete Draft Inward & Grading', description: 'Remove unapproved draft inward or grading records' },
    ],
  },
  {
    id: 'hatchery_incubation',
    name: 'Incubation, Setter Loading & Transfer',
    description: 'Incubation batches, setter tray allocation, daily machine environment logs, and hatcher transfer',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Incubation Operations', description: 'View incubation batches, setter loadings, environment logs, and transfers' },
      { key: 'create', actionType: 'create', name: 'Create Incubation Records', description: 'Create incubation batches, setter loadings, env logs, and hatcher transfers' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Incubation Records', description: 'Modify draft incubation, loading, env, or transfer entries' },
      { key: 'approve', actionType: 'approve', name: 'Approve Incubation Operations', description: 'Approve setter loadings, env logs, hatcher transfers, and batch closures' },
      { key: 'delete', actionType: 'delete', name: 'Delete Draft Incubation Records', description: 'Remove draft incubation records' },
    ],
  },
  {
    id: 'hatchery_candling',
    name: 'Egg Candling & Fertility Audit',
    description: 'Candling fertility audits, infertile clear eggs, and early embryonic mortality tracking',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Candling Audits', description: 'Inspect egg candling and fertility audit logs' },
      { key: 'create', actionType: 'create', name: 'Create Candling Audits', description: 'Record candling counts and fertility observations' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Candling Audits', description: 'Modify draft candling audit records' },
      { key: 'approve', actionType: 'approve', name: 'Approve Candling Audits', description: 'Approve candling fertility audits and update batch fertility totals' },
      { key: 'delete', actionType: 'delete', name: 'Delete Draft Candling Audits', description: 'Remove draft candling audit records' },
    ],
  },
  {
    id: 'hatchery_pullout',
    name: 'Chick Pullout & Grading',
    description: 'Hatch pullout, 1st/2nd grade DOC counts, culls, and dead-in-shell recording',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Chick Pullouts', description: 'Inspect chick pullout and grading records' },
      { key: 'create', actionType: 'create', name: 'Create Chick Pullouts', description: 'Record chick pullout quantities and hatch waste' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Chick Pullouts', description: 'Modify draft chick pullout entries' },
      { key: 'approve', actionType: 'approve', name: 'Approve Chick Pullouts', description: 'Approve chick pullout and compute batch hatchability' },
      { key: 'delete', actionType: 'delete', name: 'Delete Draft Chick Pullouts', description: 'Remove draft chick pullout entries' },
    ],
  },
  {
    id: 'hatchery_vaccination_packing',
    name: 'Vaccination, DOC Packing & Dispatch',
    description: 'Day-old chick vaccination, box packing allocation, DOC stock, and dispatch challans',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Vaccination, Packing & Dispatch', description: 'Inspect vaccination logs, DOC box packing, stock, and dispatches' },
      { key: 'create', actionType: 'create', name: 'Create Vaccination, Packing & Dispatch', description: 'Record chick vaccinations, DOC packing, and dispatch entries' },
      { key: 'update', actionType: 'edit', name: 'Edit Draft Vaccination, Packing & Dispatch', description: 'Modify draft vaccination, packing, or dispatch entries' },
      { key: 'approve', actionType: 'approve', name: 'Approve Vaccination, Packing & Dispatch', description: 'Approve vaccinations, finalize DOC packing stock, and issue dispatches' },
      { key: 'delete', actionType: 'delete', name: 'Delete Draft Vaccination, Packing & Dispatch', description: 'Remove draft vaccination, packing, or dispatch entries' },
    ],
  },
  {
    id: 'hatchery_maintenance',
    name: 'Hatchery Machine Maintenance',
    description: 'Setter and Hatcher preventive maintenance, calibration, and breakdown logs',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Machine Maintenance', description: 'Inspect machine maintenance and calibration schedules' },
      { key: 'create', actionType: 'create', name: 'Create Maintenance Logs', description: 'Schedule or log machine maintenance and calibration' },
      { key: 'update', actionType: 'edit', name: 'Edit Maintenance Logs', description: 'Update maintenance checklists and downtime hours' },
      { key: 'approve', actionType: 'approve', name: 'Complete Maintenance Logs', description: 'Approve and close completed machine maintenance tasks' },
    ],
  },
  {
    id: 'hatchery_reports',
    name: 'Hatchery Operational Reports',
    description: 'Branch-wise hatchability, fertility, egg reconciliation, machine utilization, and DOC dispatch reports',
    category: 'Hatchery Operations',
    actions: [
      { key: 'read', actionType: 'view', name: 'View Hatchery Reports', description: 'View Hatchery analytical reports and batch summaries' },
      { key: 'export', actionType: 'export', name: 'Export Hatchery Reports', description: 'Export Hatchery reports to Excel/CSV' },
      { key: 'print', actionType: 'print', name: 'Print Hatchery Reports', description: 'Print Hatchery performance and dispatch reports' },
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
 * Maps a list of permissions, expanding any `<module>.manage` to all configured actions for that module
 * (unless Coming Soon non-executable), and optionally mapping legacy v1 coarse actions to granular ones.
 */
export function expandEffectivePermissions(permissions = [], { legacyAliasExpand = true } = {}) {
  const expanded = new Set();
  const permSet = new Set(permissions);

  for (const mod of ERP_MODULES) {
    const hasManage = permSet.has(`${mod.id}.manage`);
    for (const act of mod.actions) {
      if (mod.comingSoon && act.key !== 'read' && hasManage) continue;
      const specificKey = `${mod.id}.${act.key}`;
      if (hasManage || permSet.has(specificKey)) {
        expanded.add(specificKey);
      }
    }
    if (hasManage) {
      expanded.add(`${mod.id}.manage`);
    }
  }

  if (legacyAliasExpand) {
    if (permSet.has('vouchers.create')) expanded.add('vouchers.post');
    if (permSet.has('vouchers.delete')) expanded.add('vouchers.cancel');
    if (permSet.has('reports.export')) expanded.add('reports.download');
    if (permSet.has('vouchers.read')) expanded.add('bill_allocations.read');
    if (permSet.has('vouchers.create') && permSet.has('vouchers.update')) {
      expanded.add('bill_allocations.allocate');
    }
    if (permSet.has('vouchers.update')) expanded.add('bill_allocations.hold');
    if (permSet.has('vouchers.delete')) expanded.add('bill_allocations.revert');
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
export const CUSTOM_ROLE_EXCLUDED_MODULES = ['system_settings', 'groups', 'crm'];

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

export const SUPER_ADMIN_ONLY_MODULES = ['system_settings', 'groups', 'crm'];

export const SUPER_ADMIN_ONLY_PERMISSIONS = [
  'companies.create',
  'companies.update',
  'companies.archive',
  'companies.close_fy',
  'groups.manage',
  'system_settings.read',
  'system_settings.update',
  'system_settings.manage',
  'crm.read',
  'crm.create',
  'crm.update',
  'crm.delete',
  'crm.export',
  'crm.import',
  'crm.manage',
];

export const BREEDER_MODULE_IDS = [
  'breeder_masters',
  'breeder_sheds',
  'breeder_flocks',
  'breeder_production',
  'breeder_egg_grading',
  'breeder_vaccination',
  'breeder_procurement',
  'breeder_inventory',
  'breeder_dispatch',
  'breeder_costing',
  'breeder_reports',
];

export const BREEDER_ALL_PERMISSIONS = Array.from(
  new Set(
    ERP_MODULES.filter((m) => BREEDER_MODULE_IDS.includes(m.id)).flatMap((m) => [
      ...(m.actions || []).map((act) => `${m.id}.${act.key}`),
      `${m.id}.manage`,
    ])
  )
);

export const HATCHERY_MODULE_IDS = [
  'hatchery',
  'hatchery_masters',
  'hatchery_inward',
  'hatchery_incubation',
  'hatchery_candling',
  'hatchery_pullout',
  'hatchery_vaccination_packing',
  'hatchery_maintenance',
  'hatchery_reports',
];

export const HATCHERY_READ_PERMISSIONS = HATCHERY_MODULE_IDS.map((id) => `${id}.read`);

export const HATCHERY_ALL_PERMISSIONS = Array.from(
  new Set(
    ERP_MODULES.filter((m) => HATCHERY_MODULE_IDS.includes(m.id)).flatMap((m) => [
      ...(m.actions || []).map((act) => `${m.id}.${act.key}`),
      `${m.id}.manage`,
    ])
  )
);

/**
 * The complete permission set of the fixed Super Admin role: companies, groups, users, roles
 * and system settings. Operational modules (accounting, Breeder, Hatchery, CRM, FPO, villages,
 * inventory, HR and so on) are deliberately absent; the API gate in middleware/auth.js enforces
 * the same boundary.
 */
export const SUPER_ADMIN_PLATFORM_PERMISSIONS = [
  'companies.read',
  'companies.create',
  'companies.update',
  'companies.archive',
  'companies.close_fy',
  'groups.read',
  'groups.manage',
  'users.read',
  'users.create',
  'users.update',
  'users.disable',
  'users.manage_settings',
  'roles.read',
  'roles.create',
  'roles.update',
  'roles.delete',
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
  'bill_allocations',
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
    name: 'Purchasing (GRN)',
    description: 'Goods Receipt Notes: receipt of material from suppliers, approval, and stock posting',
    category: 'Inventory Transactions',
    comingSoon: false,
    actions: [
      { key: 'read', name: 'View GRN', description: 'View Goods Receipt Notes', actionType: 'view' },
      { key: 'create', name: 'Create GRN', description: 'Create Goods Receipt Notes and submit them for approval', actionType: 'create' },
      { key: 'update', name: 'Edit GRN', description: 'Edit draft and rejected Goods Receipt Notes', actionType: 'edit' },
      { key: 'delete', name: 'Cancel GRN', description: 'Cancel Goods Receipt Notes (an approved GRN also needs the approve permission)', actionType: 'delete' },
      { key: 'approve', name: 'Approve / Reject GRN', description: 'Approve GRNs created by others, which posts stock, or reject them', actionType: 'approve' },
      { key: 'export', name: 'Export GRN', description: 'Export the GRN list', actionType: 'export' },
      { key: 'print', name: 'Print GRN', description: 'Print GRN slips', actionType: 'print' },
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
    description: 'Customer relationship pipeline configuration & lead stages (Super Admin Platform Module)',
    category: 'Administration',
    comingSoon: true,
    superAdminOnly: true,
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
 * Excludes Super Admin-only permissions (company create/archive/close_fy, groups, system_settings)
 * and never grants executable write/approval permissions on Coming Soon modules.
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

/** A planned module stays locked until its own `comingSoon` flag is switched off. */
export function isComingSoonModule(moduleId) {
  return PLANNED_MODULE_IDS.includes(moduleId) && ERP_MODULES.find((m) => m.id === moduleId)?.comingSoon !== false;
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

  if (isComingSoonModule(moduleId) && systemSettings?.modules?.showComingSoonModules === false) {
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
    if (BREEDER_MODULE_IDS.includes(moduleId) || moduleId === 'breeder') {
      return (
        company.enabledModules.includes('breeder') ||
        company.enabledModules.includes(moduleId)
      );
    }
    if (moduleId === 'fpo' || moduleId === 'fpo_branch_mapping') {
      return true;
    }
    if (HATCHERY_MODULE_IDS.includes(moduleId) || moduleId === 'hatchery') {
      return (
        company.enabledModules.includes('hatchery') ||
        company.enabledModules.includes(moduleId)
      );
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
        'bill_allocations.read',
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
        'bill_allocations.allocate',
        'vouchers.create',
        'vouchers.post',
        'transactions.create',
      ],
      edit: [
        'accounting_groups.update',
        'ledgers.update',
        'ledgers.manage_settings',
        'cost_categories.update',
        'cost_centres.update',
        'voucher_types.update',
        'tds_configuration.update',
        'service_charges_others.update',
        'budgets.update',
        'interest_calculation.configure',
        'credit_limits.manage',
        'banking.reconcile',
        'bill_allocations.hold',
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
        'vouchers.cancel',
      ],
      approve: [
        'vouchers.approve',
        'vouchers.reject',
        'vouchers.reverse',
        'budgets.approve',
        'credit_limits.override',
        'credit_limits.approve',
        'credit_limits.reject',
        'banking.unmatch',
        'bill_allocations.revert',
        'interest_calculation.reverse',
      ],
      export_import_print: [
        'ledgers.export',
        'ledgers.import',
        'budgets.export',
        'banking.import_statement',
        'banking.export',
        'banking.print',
        'vouchers.export',
        'vouchers.print',
        'reports.export',
        'reports.download',
        'reports.print',
      ],
    },
  },
  {
    id: 'breeder',
    name: 'MPWPCL Breeder Operations',
    description: 'Singleton Breeder Unit, Breeds, Sheds, Flock Lifecycle, Production, FEFO Store & Costing',
    category: 'Operational Modules',
    comingSoon: false,
    actionBuckets: {
      view: [
        'breeder_masters.read',
        'breeder_sheds.read',
        'breeder_flocks.read',
        'breeder_production.read',
        'breeder_egg_grading.read',
        'breeder_vaccination.read',
        'breeder_procurement.read',
        'breeder_inventory.read',
        'breeder_dispatch.read',
        'breeder_costing.read',
        'breeder_reports.read',
      ],
      create: [
        'breeder_masters.create',
        'breeder_sheds.create',
        'breeder_flocks.create',
        'breeder_production.create',
        'breeder_egg_grading.create',
        'breeder_vaccination.create',
        'breeder_procurement.create',
        'breeder_inventory.create',
        'breeder_dispatch.create',
      ],
      edit: [
        'breeder_masters.update',
        'breeder_sheds.update',
        'breeder_flocks.update',
        'breeder_production.update',
        'breeder_egg_grading.update',
        'breeder_vaccination.update',
        'breeder_procurement.update',
        'breeder_inventory.update',
        'breeder_dispatch.update',
      ],
      delete: [
        'breeder_masters.delete',
        'breeder_sheds.delete',
        'breeder_flocks.delete',
      ],
      approve: [
        'breeder_flocks.approve',
        'breeder_production.approve',
        'breeder_egg_grading.approve',
        'breeder_vaccination.approve',
        'breeder_procurement.approve',
        'breeder_inventory.approve',
        'breeder_dispatch.approve',
        'breeder_costing.approve',
      ],
      export_import_print: [
        'breeder_inventory.export',
        'breeder_dispatch.export',
        'breeder_costing.export',
        'breeder_reports.export',
        'breeder_reports.print',
      ],
    },
  },
  {
    id: 'hatchery',
    name: 'MPWPCL Hatchery Operations',
    description: 'Branch-wise Hatchery Configuration, Machines, Egg Inward, Incubation, Candling, Pullout & DOC Dispatch',
    category: 'Operational Modules',
    comingSoon: false,
    actionBuckets: {
      view: [
        'hatchery.read',
        'hatchery_masters.read',
        'hatchery_inward.read',
        'hatchery_incubation.read',
        'hatchery_candling.read',
        'hatchery_pullout.read',
        'hatchery_vaccination_packing.read',
        'hatchery_maintenance.read',
        'hatchery_reports.read',
      ],
      create: [
        'hatchery_masters.create',
        'hatchery_inward.create',
        'hatchery_incubation.create',
        'hatchery_candling.create',
        'hatchery_pullout.create',
        'hatchery_vaccination_packing.create',
        'hatchery_maintenance.create',
      ],
      edit: [
        'hatchery_masters.update',
        'hatchery_inward.update',
        'hatchery_incubation.update',
        'hatchery_candling.update',
        'hatchery_pullout.update',
        'hatchery_vaccination_packing.update',
        'hatchery_maintenance.update',
      ],
      delete: [
        'hatchery_masters.delete',
        'hatchery_inward.delete',
        'hatchery_incubation.delete',
        'hatchery_candling.delete',
        'hatchery_pullout.delete',
        'hatchery_vaccination_packing.delete',
      ],
      approve: [
        'hatchery_inward.approve',
        'hatchery_incubation.approve',
        'hatchery_candling.approve',
        'hatchery_pullout.approve',
        'hatchery_vaccination_packing.approve',
        'hatchery_maintenance.approve',
      ],
      export_import_print: [
        'hatchery_reports.export',
        'hatchery_reports.print',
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
    name: 'Purchasing (GRN)',
    description: 'Goods Receipt Notes: receipt of material from suppliers, approval & stock posting',
    category: 'Inventory Transactions',
    comingSoon: false,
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
  if (SUPER_ADMIN_ONLY_MODULES.includes(highLevelId)) {
    return false;
  }
  if (highLevelId === 'mis_reports_group') {
    return (
      isModuleEnabledForCompany('mis', company, systemSettings) ||
      isModuleEnabledForCompany('mis_reports', company, systemSettings)
    );
  }
  if (highLevelId === 'company_branch_management' || highLevelId === 'users' || highLevelId === 'roles') {
    const restricted = new Set(
      systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings', 'crm']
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
    if (filterByContext && mod.comingSoon) {
      return acc;
    }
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
    systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings', 'crm']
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

/**
 * Returns true if a permission represents an executable write/transactional operation
 * on a Coming Soon module (which must remain disabled/non-grantable).
 */
export function isComingSoonExecutablePermission(permissionKey = '') {
  if (!permissionKey || typeof permissionKey !== 'string') return false;
  const [modId, action] = permissionKey.split('.');
  if (!isComingSoonModule(modId)) return false;
  // Allow only passive read/view preview flag for sidebar Coming Soon visibility
  return action !== 'read';
}

/**
 * Helper to construct a Level-4 Operation descriptor cleanly.
 */
function op(opType, permissionKey, label, comingSoon = false) {
  return {
    id: `${opType}:${permissionKey}`,
    opType,
    permissionKey,
    label,
    comingSoon,
    executable: !comingSoon || opType === 'view',
  };
}

/**
 * Complete 4-Level Hierarchical ERP Module Registry:
 * Level 1: Module -> Level 2: Submodule -> Level 3: Feature / Screen -> Level 4: Operations
 */
export const ERP_MODULE_TREE = [
  {
    id: 'company_management',
    name: 'Company Management',
    description: 'Company statutory profiles, corporate groupings, and multi-branch setup',
    category: 'Core Administration',
    comingSoon: false,
    submodules: [
      {
        id: 'company_profile',
        name: 'Company Profile',
        features: [
          {
            id: 'company_records',
            name: 'Company Master & Financial Year',
            operations: [
              op('view', 'companies.read', 'View Company Profile'),
              op('create', 'companies.create', 'Create Company (Super Admin)'),
              op('edit', 'companies.update', 'Edit Company Details (Super Admin)'),
              op('delete', 'companies.archive', 'Archive / Restore Company (Super Admin)'),
              op('manage_settings', 'companies.close_fy', 'Close Financial Year (Super Admin)'),
            ],
          },
        ],
      },
      {
        id: 'group_management',
        name: 'Group Management',
        superAdminOnly: true,
        features: [
          {
            id: 'corporate_groups',
            name: 'Parent & Subsidiary Group Companies',
            operations: [
              op('view', 'groups.read', 'View Corporate Groups'),
              op('manage_settings', 'groups.manage', 'Manage Corporate Groups (Super Admin)'),
            ],
          },
        ],
      },
      {
        id: 'branch_management',
        name: 'Branch Management',
        features: [
          {
            id: 'branch_units',
            name: 'Operational Branches & Branch Groups',
            operations: [
              op('view', 'branches.read', 'View Branches'),
              op('create', 'branches.create', 'Create Branch'),
              op('edit', 'branches.update', 'Edit Branch'),
              op('delete', 'branches.delete', 'Delete Branch'),
              op('manage_settings', 'branches.manage', 'Administer Branch Scope & Numbering'),
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'financial_accounting',
    name: 'Financial Accounting',
    description: 'Complete Financial Accounting suite: Masters, Vouchers, AR/AP, Banking, Budgets, and Financial Statements',
    category: 'Core ERP',
    comingSoon: false,
    submodules: [
      {
        id: 'master_records',
        name: 'Master Records',
        features: [
          {
            id: 'accounting_masters',
            name: 'Chart of Accounts / Group Master',
            operations: [
              op('view', 'accounting_groups.read', 'View Accounting Groups'),
              op('create', 'accounting_groups.create', 'Create Accounting Groups'),
              op('edit', 'accounting_groups.update', 'Edit Accounting Groups'),
              op('delete', 'accounting_groups.delete', 'Delete Accounting Groups'),
            ],
          },
          {
            id: 'account_ledger_master',
            name: 'Account / Ledger & Branch Mapping Master',
            operations: [
              op('view', 'ledgers.read', 'View Account Ledgers'),
              op('create', 'ledgers.create', 'Create Account Ledgers'),
              op('edit', 'ledgers.update', 'Edit Account Ledgers'),
              op('delete', 'ledgers.delete', 'Delete Account Ledgers'),
              op('export', 'ledgers.export', 'Export Account Ledgers'),
              op('import', 'ledgers.import', 'Import Chart of Accounts'),
              op('manage_settings', 'ledgers.manage_settings', 'Manage Branch Account Mappings'),
            ],
          },
          {
            id: 'party_employee_masters',
            name: 'Party & Employee Masters (Vendors, Customers, Staff)',
            operations: [
              op('view', 'ledgers.read', 'View Party & Employee Masters'),
              op('create', 'ledgers.create', 'Create Party & Employee Masters'),
              op('edit', 'ledgers.update', 'Edit Party & Employee Masters'),
              op('delete', 'ledgers.delete', 'Delete Unused Party Masters'),
            ],
          },
          {
            id: 'tax_compliance_configs',
            name: 'Configurations (TDS, GST, Service Charges, Operational Batches)',
            operations: [
              op('view', 'tds_configuration.read', 'View TDS & Tax Configs'),
              op('create', 'tds_configuration.create', 'Create TDS & Tax Configs'),
              op('edit', 'tds_configuration.update', 'Edit TDS & Tax Configs'),
              op('delete', 'tds_configuration.delete', 'Delete TDS & Tax Configs'),
              op('view', 'service_charges_others.read', 'View Service Charges'),
              op('create', 'service_charges_others.create', 'Create Service Charges'),
              op('edit', 'service_charges_others.update', 'Edit Service Charges'),
              op('delete', 'service_charges_others.delete', 'Delete Service Charges'),
            ],
          },
        ],
      },
      {
        id: 'voucher_operations',
        name: 'Voucher Operations',
        features: [
          {
            id: 'accounting_vouchers',
            name: 'Accounting Vouchers & Register',
            operations: [
              op('view', 'vouchers.read', 'View Vouchers'),
              op('create', 'vouchers.create', 'Create Draft Vouchers'),
              op('edit', 'vouchers.update', 'Edit Vouchers'),
              op('post', 'vouchers.post', 'Post Vouchers'),
              op('cancel', 'vouchers.cancel', 'Cancel Vouchers'),
              op('reverse', 'vouchers.reverse', 'Reverse Vouchers'),
              op('delete', 'vouchers.delete', 'Delete Vouchers'),
              op('approve', 'vouchers.approve', 'Approve Vouchers'),
              op('reject', 'vouchers.reject', 'Reject Vouchers'),
              op('export', 'vouchers.export', 'Export Vouchers'),
              op('print', 'vouchers.print', 'Print Vouchers'),
            ],
          },
          {
            id: 'voucher_types_feature',
            name: 'Voucher Types & Series Configuration',
            operations: [
              op('view', 'voucher_types.read', 'View Voucher Types'),
              op('create', 'voucher_types.create', 'Create Voucher Types'),
              op('edit', 'voucher_types.update', 'Edit Voucher Types'),
              op('delete', 'voucher_types.delete', 'Delete Voucher Types'),
            ],
          },
        ],
      },
      {
        id: 'transactions',
        name: 'Transaction (AR / AP / Journal)',
        features: [
          {
            id: 'accounts_receivable',
            name: 'Accounts Receivable (Receipts, Credit Notes, Invoices)',
            operations: [
              op('view', 'transactions.read', 'View AR Transactions'),
              op('create', 'transactions.create', 'Create AR Receipts & Invoices'),
              op('edit', 'transactions.update', 'Adjust AR Entries'),
              op('post', 'vouchers.post', 'Post Receivable Invoices'),
              op('cancel', 'vouchers.cancel', 'Cancel Receivable Invoices'),
              op('print', 'vouchers.print', 'Download / Print Invoice PDFs'),
            ],
          },
          {
            id: 'accounts_payable',
            name: 'Accounts Payable (Payments, Debit Notes, Vendor Bills, SOR)',
            operations: [
              op('view', 'transactions.read', 'View AP Transactions'),
              op('create', 'transactions.create', 'Create AP Payments & Vendor Bills'),
              op('edit', 'transactions.update', 'Adjust AP Entries'),
              op('post', 'vouchers.post', 'Post Vendor Bills'),
              op('approve', 'vouchers.approve', 'Approve Service Order Records'),
            ],
          },
        ],
      },
      {
        id: 'ledgers_reports',
        name: 'Ledgers & Reports',
        features: [
          {
            id: 'financial_statements',
            name: 'Day Book, Cash/Bank Book, Trial Balance, P&L, Balance Sheet, Cash Flow, GST & Ageing',
            operations: [
              op('view', 'reports.read', 'View Accounting Reports & Statements'),
              op('export', 'reports.export', 'Export Reports (CSV/Excel)'),
              op('download', 'reports.download', 'Download Formal PDF Statements'),
              op('print', 'reports.print', 'Print Financial Statements'),
            ],
          },
        ],
      },
      {
        id: 'banking_reconciliation',
        name: 'Banking & Reconciliation',
        features: [
          {
            id: 'bank_reconciliation',
            name: 'Bank Reconciliation (BRS) & Statement Import',
            operations: [
              op('view', 'banking.read', 'View Bank Accounts & BRS'),
              op('edit', 'banking.reconcile', 'Reconcile Bank Entries'),
              op('reverse', 'banking.unmatch', 'Unmatch / Reverse Reconciliation'),
              op('import', 'banking.import_statement', 'Import CSV Bank Statements'),
              op('export', 'banking.export', 'Export BRS Statements'),
              op('print', 'banking.print', 'Print Bank Books & BRS'),
            ],
          },
        ],
      },
      {
        id: 'credit_limits_outstanding',
        name: 'Credit Limits & Outstanding',
        features: [
          {
            id: 'credit_control',
            name: 'Party Credit Limits, Ageing & Override Authorization',
            operations: [
              op('view', 'credit_limits.read', 'View Credit Limits & Outstanding'),
              op('manage_settings', 'credit_limits.manage', 'Configure Party Credit Limits'),
              op('approve', 'credit_limits.override', 'Override Credit Limits on Vouchers'),
              op('approve', 'credit_limits.approve', 'Approve Credit Limit Requests'),
              op('reject', 'credit_limits.reject', 'Reject Credit Limit Requests'),
            ],
          },
        ],
      },
      {
        id: 'manual_bill_allocation',
        name: 'Manual Bill Allocation & Hold',
        features: [
          {
            id: 'bill_allocation_hold',
            name: 'Bill-by-Bill Settlement & Payment Hold Release',
            operations: [
              op('view', 'bill_allocations.read', 'View Pending Bills & History'),
              op('create', 'bill_allocations.allocate', 'Allocate Bills Manually'),
              op('edit', 'bill_allocations.hold', 'Hold / Release Bills'),
              op('reverse', 'bill_allocations.revert', 'Revert Bill Allocations'),
            ],
          },
        ],
      },
      {
        id: 'interest_calculation',
        name: 'Interest Calculation',
        features: [
          {
            id: 'interest_engine',
            name: 'Overdue Interest Rules & Voucher Posting',
            operations: [
              op('view', 'interest_calculation.read', 'View Interest Reports & Parameters'),
              op('edit', 'interest_calculation.configure', 'Configure Interest Rules'),
              op('create', 'interest_calculation.calculate', 'Calculate Overdue Interest'),
              op('post', 'interest_calculation.post', 'Post Interest Vouchers'),
              op('reverse', 'interest_calculation.reverse', 'Reverse Posted Interest'),
            ],
          },
        ],
      },
      {
        id: 'budget_management',
        name: 'Budget Management',
        features: [
          {
            id: 'budget_allocations',
            name: 'Budgets & Variance Tracking',
            operations: [
              op('view', 'budgets.read', 'View Budgets & Budget vs Actual'),
              op('create', 'budgets.create', 'Create Budgets'),
              op('edit', 'budgets.update', 'Edit Budgets'),
              op('delete', 'budgets.delete', 'Delete Budgets'),
              op('approve', 'budgets.approve', 'Approve Budget Revisions'),
              op('export', 'budgets.export', 'Export Budget Reports'),
            ],
          },
        ],
      },
      {
        id: 'cost_centres_categories',
        name: 'Cost Centres & Categories',
        features: [
          {
            id: 'cost_dimensions',
            name: 'Cost Categories & Cost Centres Hierarchy',
            operations: [
              op('view', 'cost_categories.read', 'View Cost Categories'),
              op('create', 'cost_categories.create', 'Create Cost Categories'),
              op('edit', 'cost_categories.update', 'Edit Cost Categories'),
              op('delete', 'cost_categories.delete', 'Delete Cost Categories'),
              op('view', 'cost_centres.read', 'View Cost Centres'),
              op('create', 'cost_centres.create', 'Create Cost Centres'),
              op('edit', 'cost_centres.update', 'Edit Cost Centres'),
              op('delete', 'cost_centres.delete', 'Delete Cost Centres'),
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'administration',
    name: 'User & RBAC Administration',
    description: 'Company user accounts, role matrix governance, and system security controls',
    category: 'Administration',
    comingSoon: false,
    submodules: [
      {
        id: 'user_management',
        name: 'User Management',
        features: [
          {
            id: 'user_directory',
            name: 'User Accounts, Branch Scope & Password Resets',
            operations: [
              op('view', 'users.read', 'View Users'),
              op('create', 'users.create', 'Create Users'),
              op('edit', 'users.update', 'Edit Users & Assign Roles'),
              op('delete', 'users.disable', 'Activate / Disable Users'),
              op('manage_settings', 'users.manage_settings', 'Manage User Security & Overrides'),
            ],
          },
        ],
      },
      {
        id: 'role_management',
        name: 'Role & Permission Management',
        features: [
          {
            id: 'rbac_roles',
            name: 'Custom Roles, Cloning & Audit History',
            operations: [
              op('view', 'roles.read', 'View Roles & Audit Logs'),
              op('create', 'roles.create', 'Create & Clone Roles'),
              op('edit', 'roles.update', 'Edit Role Permissions & Assign Staff'),
              op('delete', 'roles.delete', 'Delete Custom Roles'),
            ],
          },
        ],
      },
      {
        id: 'system_settings_admin',
        name: 'System Settings & Global Policy',
        superAdminOnly: true,
        features: [
          {
            id: 'global_erp_config',
            name: 'Branding, Theme, Security Limits & Company Ceilings',
            operations: [
              op('view', 'system_settings.read', 'View Global Settings (Super Admin)'),
              op('manage_settings', 'system_settings.update', 'Modify Global Settings & Ceilings (Super Admin)'),
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'breeder',
    name: 'MPWPCL Breeder Operations',
    description: 'Single global Breeder Unit, Breeds, Sheds, Flocks, Production, Procurement, FEFO Store & Costing',
    category: 'Operational Modules',
    comingSoon: false,
    submodules: [
      {
        id: 'breeder_masters',
        name: 'Breeder Masters',
        features: [
          {
            id: 'breeder_unit_breeds',
            name: 'Singleton Breeder Unit & Breed Standards',
            operations: [
              op('view', 'breeder_masters.read', 'View Breeder Unit & Breeds'),
              op('create', 'breeder_masters.create', 'Create Breed Masters'),
              op('edit', 'breeder_masters.update', 'Edit Breeder Unit Config & Breeds'),
              op('delete', 'breeder_masters.delete', 'Delete Unused Breeds'),
            ],
          },
        ],
      },
      {
        id: 'breeder_sheds',
        name: 'Breeder-Shed Master',
        features: [
          {
            id: 'breeder_sheds_feature',
            name: 'Poultry Sheds & Cost Centre Linkage',
            operations: [
              op('view', 'breeder_sheds.read', 'View Sheds'),
              op('create', 'breeder_sheds.create', 'Create Sheds'),
              op('edit', 'breeder_sheds.update', 'Edit Sheds'),
              op('delete', 'breeder_sheds.delete', 'Delete Sheds'),
            ],
          },
        ],
      },
      {
        id: 'breeder_flocks',
        name: 'Flock Management',
        features: [
          {
            id: 'breeder_flocks_feature',
            name: 'Flock / Batch Lifecycle & Housing',
            operations: [
              op('view', 'breeder_flocks.read', 'View Flocks'),
              op('create', 'breeder_flocks.create', 'Create Flocks'),
              op('edit', 'breeder_flocks.update', 'Edit Flocks & Shed Transfers'),
              op('approve', 'breeder_flocks.approve', 'Approve / Close Flocks'),
              op('delete', 'breeder_flocks.delete', 'Delete Flocks'),
            ],
          },
        ],
      },
      {
        id: 'breeder_production',
        name: 'Production',
        features: [
          {
            id: 'breeder_production_feature',
            name: 'Daily Shed Performance, Mortality & Feed Logs',
            operations: [
              op('view', 'breeder_production.read', 'View Daily Shed Logs'),
              op('create', 'breeder_production.create', 'Create Daily Shed Logs'),
              op('edit', 'breeder_production.update', 'Edit Daily Shed Logs'),
              op('approve', 'breeder_production.approve', 'Approve / Post Daily Logs'),
            ],
          },
        ],
      },
      {
        id: 'breeder_egg_grading',
        name: 'Egg Grading',
        features: [
          {
            id: 'breeder_egg_grading_feature',
            name: 'Egg Collection & Grade Classification',
            operations: [
              op('view', 'breeder_egg_grading.read', 'View Egg Grading'),
              op('create', 'breeder_egg_grading.create', 'Record Egg Collections'),
              op('edit', 'breeder_egg_grading.update', 'Edit Egg Grading'),
              op('approve', 'breeder_egg_grading.approve', 'Post Egg Grading'),
            ],
          },
        ],
      },
      {
        id: 'breeder_vaccination',
        name: 'Vaccination',
        features: [
          {
            id: 'breeder_vaccination_feature',
            name: 'Vaccination Schedules & Medication Issue',
            operations: [
              op('view', 'breeder_vaccination.read', 'View Vaccinations'),
              op('create', 'breeder_vaccination.create', 'Schedule Vaccinations'),
              op('edit', 'breeder_vaccination.update', 'Edit Vaccinations'),
              op('approve', 'breeder_vaccination.approve', 'Complete Vaccinations'),
            ],
          },
        ],
      },
      {
        id: 'breeder_procurement',
        name: 'Procurement',
        features: [
          {
            id: 'breeder_procurement_feature',
            name: 'Purchase Indents, Contracts, PO, Weighment & QC',
            operations: [
              op('view', 'breeder_procurement.read', 'View Breeder Procurement'),
              op('create', 'breeder_procurement.create', 'Create Indents, POs, Weighments, QC'),
              op('edit', 'breeder_procurement.update', 'Edit Procurement Docs'),
              op('approve', 'breeder_procurement.approve', 'Approve PO / QC / GRN'),
            ],
          },
        ],
      },
      {
        id: 'breeder_inventory',
        name: 'Inventory',
        features: [
          {
            id: 'breeder_inventory_feature',
            name: 'FEFO Store, Cold Room Lots & Expiry Alerts',
            operations: [
              op('view', 'breeder_inventory.read', 'View Breeder Store & Lots'),
              op('create', 'breeder_inventory.create', 'Create Store Transfers'),
              op('edit', 'breeder_inventory.update', 'Edit Store Lots'),
              op('approve', 'breeder_inventory.approve', 'Quarantine / Approve Stock'),
              op('export', 'breeder_inventory.export', 'Export Breeder Stock'),
            ],
          },
        ],
      },
      {
        id: 'breeder_dispatch',
        name: 'Dispatch',
        features: [
          {
            id: 'breeder_dispatch_feature',
            name: 'Hatching Egg, Commercial Egg & Bird Dispatch',
            operations: [
              op('view', 'breeder_dispatch.read', 'View Dispatches'),
              op('create', 'breeder_dispatch.create', 'Create Dispatches'),
              op('edit', 'breeder_dispatch.update', 'Edit Dispatches'),
              op('approve', 'breeder_dispatch.approve', 'Approve / Issue Dispatch'),
              op('export', 'breeder_dispatch.export', 'Export Dispatches'),
            ],
          },
        ],
      },
      {
        id: 'breeder_costing',
        name: 'Costing',
        features: [
          {
            id: 'breeder_costing_feature',
            name: 'Flock Batch Costing & Mortality Write-Offs',
            operations: [
              op('view', 'breeder_costing.read', 'View Flock Costing'),
              op('approve', 'breeder_costing.approve', 'Post Costing Journals'),
              op('export', 'breeder_costing.export', 'Export Costing Reports'),
            ],
          },
        ],
      },
      {
        id: 'breeder_reports',
        name: 'Reports',
        features: [
          {
            id: 'breeder_reports_feature',
            name: 'Breeder KPI & Livability Analytics',
            operations: [
              op('view', 'breeder_reports.read', 'View Breeder Reports'),
              op('export', 'breeder_reports.export', 'Export Breeder Reports'),
              op('print', 'breeder_reports.print', 'Print Breeder Reports'),
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'fpo_management',
    name: 'FPO Management',
    description: 'Farmer Producer Organization profiles, statutory masters, and branding controls',
    category: 'FPO Management',
    comingSoon: false,
    submodules: [
      {
        id: 'fpo_master',
        name: 'FPO Master',
        features: [
          {
            id: 'fpo_profile_master',
            name: 'FPO Profile & Statutory Registration',
            operations: [
              op('view', 'fpo.read', 'View FPO Master & Profiles'),
              op('create', 'fpo.create', 'Create FPO Profiles'),
              op('edit', 'fpo.update', 'Edit FPO Profiles'),
              op('delete', 'fpo.disable', 'Activate / Deactivate / Delete FPOs'),
            ],
          },
        ],
      },
      {
        id: 'fpo_branch_mapping',
        name: 'FPO Branch Mapping',
        features: [
          {
            id: 'fpo_branch_mapping_feature',
            name: 'Branch Linkage, Primary Branch & Mapping History',
            operations: [
              op('view', 'fpo_branch_mapping.read', 'View FPO Branch Mappings & History'),
              op('create', 'fpo_branch_mapping.create', 'Create FPO Branch Mappings'),
              op('edit', 'fpo_branch_mapping.update', 'Update Mappings & Set Primary Branch'),
              op('delete', 'fpo_branch_mapping.disable', 'Disable FPO Branch Mappings'),
            ],
          },
        ],
      },
      {
        id: 'village_mapping',
        name: 'Village Mapping',
        features: [
          {
            id: 'village_master_feature',
            name: 'Village Master, Mapping History & Excel Migration',
            operations: [
              op('view', 'village.read', 'View Villages & Mapping History'),
              op('create', 'village.create', 'Create & Import Villages'),
              op('edit', 'village.update', 'Edit & Reassign Villages'),
              op('delete', 'village.disable', 'Activate / Deactivate / Delete Villages'),
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'hatchery',
    name: 'MPWPCL Hatchery Operations',
    description: 'Branch-wise Hatchery Configuration, Machines, Egg Inward, Incubation, Candling, Pullout, Vaccination, Packing & DOC Dispatch',
    category: 'Operational Modules',
    comingSoon: false,
    submodules: [
      {
        id: 'hatchery_overview',
        name: 'Hatchery Dashboard',
        features: [
          {
            id: 'hatchery_dashboard_feature',
            name: 'Branch KPIs & Incubation Overview',
            operations: [
              op('view', 'hatchery.read', 'View Hatchery Dashboard'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_masters',
        name: 'Hatchery Masters',
        features: [
          {
            id: 'hatchery_masters_feature',
            name: 'Branch Config, Setter/Hatcher Machines & Incubation Settings',
            operations: [
              op('view', 'hatchery_masters.read', 'View Hatchery Masters'),
              op('create', 'hatchery_masters.create', 'Create Hatchery Masters'),
              op('edit', 'hatchery_masters.update', 'Edit Hatchery Masters'),
              op('delete', 'hatchery_masters.delete', 'Delete Hatchery Masters'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_inward',
        name: 'Egg Inward & Grading',
        features: [
          {
            id: 'hatchery_inward_feature',
            name: 'Hatching Egg Inward, Grading & Fumigation',
            operations: [
              op('view', 'hatchery_inward.read', 'View Egg Inward & Grading'),
              op('create', 'hatchery_inward.create', 'Create Egg Inward & Grading'),
              op('edit', 'hatchery_inward.update', 'Edit Draft Inward & Grading'),
              op('approve', 'hatchery_inward.approve', 'Approve Egg Inward & Grading'),
              op('delete', 'hatchery_inward.delete', 'Delete Draft Inward & Grading'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_incubation',
        name: 'Incubation & Transfer',
        features: [
          {
            id: 'hatchery_incubation_feature',
            name: 'Incubation Batches, Setter Loading, Env Logs & Hatcher Transfer',
            operations: [
              op('view', 'hatchery_incubation.read', 'View Incubation Operations'),
              op('create', 'hatchery_incubation.create', 'Create Incubation Records'),
              op('edit', 'hatchery_incubation.update', 'Edit Draft Incubation Records'),
              op('approve', 'hatchery_incubation.approve', 'Approve Incubation Operations'),
              op('delete', 'hatchery_incubation.delete', 'Delete Draft Incubation Records'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_candling',
        name: 'Candling & Fertility Audit',
        features: [
          {
            id: 'hatchery_candling_feature',
            name: 'Egg Candling & Fertility Audit',
            operations: [
              op('view', 'hatchery_candling.read', 'View Candling Audits'),
              op('create', 'hatchery_candling.create', 'Create Candling Audits'),
              op('edit', 'hatchery_candling.update', 'Edit Draft Candling Audits'),
              op('approve', 'hatchery_candling.approve', 'Approve Candling Audits'),
              op('delete', 'hatchery_candling.delete', 'Delete Draft Candling Audits'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_pullout',
        name: 'Chick Pullout & Grading',
        features: [
          {
            id: 'hatchery_pullout_feature',
            name: 'Chick Pullout, Grades & Hatch Waste',
            operations: [
              op('view', 'hatchery_pullout.read', 'View Chick Pullouts'),
              op('create', 'hatchery_pullout.create', 'Create Chick Pullouts'),
              op('edit', 'hatchery_pullout.update', 'Edit Draft Chick Pullouts'),
              op('approve', 'hatchery_pullout.approve', 'Approve Chick Pullouts'),
              op('delete', 'hatchery_pullout.delete', 'Delete Draft Chick Pullouts'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_vaccination_packing',
        name: 'Vaccination, Packing & Dispatch',
        features: [
          {
            id: 'hatchery_vaccination_packing_feature',
            name: 'Vaccination, DOC Box Packing & Dispatch',
            operations: [
              op('view', 'hatchery_vaccination_packing.read', 'View Vaccination, Packing & Dispatch'),
              op('create', 'hatchery_vaccination_packing.create', 'Create Vaccination, Packing & Dispatch'),
              op('edit', 'hatchery_vaccination_packing.update', 'Edit Draft Vaccination, Packing & Dispatch'),
              op('approve', 'hatchery_vaccination_packing.approve', 'Approve Vaccination, Packing & Dispatch'),
              op('delete', 'hatchery_vaccination_packing.delete', 'Delete Draft Vaccination, Packing & Dispatch'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_maintenance',
        name: 'Machine Maintenance',
        features: [
          {
            id: 'hatchery_maintenance_feature',
            name: 'Setter & Hatcher Preventive Maintenance & Calibration',
            operations: [
              op('view', 'hatchery_maintenance.read', 'View Machine Maintenance'),
              op('create', 'hatchery_maintenance.create', 'Create Maintenance Logs'),
              op('edit', 'hatchery_maintenance.update', 'Edit Maintenance Logs'),
              op('approve', 'hatchery_maintenance.approve', 'Complete Maintenance Logs'),
            ],
          },
        ],
      },
      {
        id: 'hatchery_reports',
        name: 'Hatchery Reports',
        features: [
          {
            id: 'hatchery_reports_feature',
            name: 'Branch Hatchability, Fertility & Dispatch Reports',
            operations: [
              op('view', 'hatchery_reports.read', 'View Hatchery Reports'),
              op('export', 'hatchery_reports.export', 'Export Hatchery Reports'),
              op('print', 'hatchery_reports.print', 'Print Hatchery Reports'),
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'purchasing',
    name: 'Purchasing (GRN)',
    description: 'Goods Receipt Notes: receipt of material from suppliers, approval, and stock posting',
    category: 'Operational Modules',
    comingSoon: false,
    submodules: [
      {
        id: 'goods_receipts',
        name: 'Goods Receipt Note (GRN)',
        features: [
          {
            id: 'goods_receipts_feature',
            name: 'GRN Entry, Approval & Stock Posting',
            operations: [
              op('view', 'purchasing.read', 'View GRN'),
              op('create', 'purchasing.create', 'Create & Submit GRN'),
              op('edit', 'purchasing.update', 'Edit Draft / Rejected GRN'),
              op('delete', 'purchasing.delete', 'Cancel GRN'),
              op('approve', 'purchasing.approve', 'Approve / Reject GRN (posts stock)'),
              op('export', 'purchasing.export', 'Export GRN List'),
              op('print', 'purchasing.print', 'Print GRN'),
            ],
          },
        ],
      },
    ],
  },
  // Upcoming ERP Modules (Registered as Coming Soon - Non-Executable)
  ...[
    { id: 'inventory_management', name: 'Inventory Management', subId: 'inventory_ops', subName: 'Stock, Warehouses & Transfers', featName: 'Inventory Workspace (Coming Soon)' },
    { id: 'sales_distribution', name: 'Sales & Distribution', subId: 'sales_ops', subName: 'Quotes, Sales Orders & Dispatch', featName: 'Sales & Distribution Workspace (Coming Soon)' },
    { id: 'production_management', name: 'Production Management', subId: 'production_ops', subName: 'BOM, Work Orders & Shop Floor', featName: 'Production Workspace (Coming Soon)' },
    { id: 'hr_payroll', name: 'HR & Payroll', subId: 'hr_ops', subName: 'Attendance, Leave & Payroll Runs', featName: 'HR & Payroll Workspace (Coming Soon)' },
    {
      id: 'mis',
      name: 'MIS',
      subId: 'mis_reports_sub',
      subName: 'MIS Reports',
      featName: 'Executive MIS & Intelligence Reports (Coming Soon)',
      extraViewKey: 'mis_reports.read',
    },
    { id: 'crm', name: 'CRM', subId: 'crm_ops', subName: 'Pipeline, Leads & Opportunities', featName: 'CRM Pipeline Workspace (Coming Soon)' },
  ].map((u) => ({
    id: u.id,
    name: u.name,
    description: `${u.name} module is planned for an upcoming ERP release (Coming Soon — executable operations locked).`,
    category: 'Upcoming Modules (Coming Soon)',
    comingSoon: true,
    submodules: [
      {
        id: u.subId,
        name: u.subName,
        comingSoon: true,
        features: [
          {
            id: `${u.id}_preview`,
            name: u.featName,
            comingSoon: true,
            operations: [
              op('view', `${u.id}.read`, `Preview ${u.name} (Coming Soon)`, true),
              ...(u.extraViewKey ? [op('view', u.extraViewKey, 'Preview MIS Reports (Coming Soon)', true)] : []),
              op('create', `${u.id}.create`, `Create (Unavailable - Coming Soon)`, true),
              op('edit', `${u.id}.update`, `Edit (Unavailable - Coming Soon)`, true),
              op('delete', `${u.id}.delete`, `Delete (Unavailable - Coming Soon)`, true),
              op('approve', `${u.id}.approve`, `Approve (Unavailable - Coming Soon)`, true),
              op('export', `${u.id}.export`, `Export (Unavailable - Coming Soon)`, true),
            ],
          },
        ],
      },
    ],
  })),
];

/**
 * Returns the 4-level ERP Module Tree filtered by company enabledModules, permission ceilings, and actor permissions.
 */
export function getModuleTreeRegistryPayload(context = null) {
  const filterByContext = !!context;
  const isSuperAdmin = !!context?.isSuperAdmin;
  const userPermSet = new Set(context?.userPermissions || []);
  const company = context?.company || null;
  const systemSettings = context?.systemSettings || null;
  const restrictedModules = new Set(
    systemSettings?.security?.companyAdminRestrictedModules || ['companies', 'groups', 'system_settings', 'crm']
  );
  const ceilingSet =
    company && Array.isArray(company.permissionCeilings)
      ? new Set(company.permissionCeilings)
      : null;

  const isOpPermitted = (opItem) => {
    // Never allow executable operations on Coming Soon modules
    if (opItem.comingSoon && opItem.opType !== 'view') {
      return false;
    }
    if (!filterByContext || isSuperAdmin) return true;
    const perm = opItem.permissionKey;
    const [modId] = perm.split('.');
    if (SUPER_ADMIN_ONLY_PERMISSIONS.includes(perm) || SUPER_ADMIN_ONLY_MODULES.includes(modId)) {
      return false;
    }
    if (restrictedModules.has(modId) && modId !== 'companies') {
      return false;
    }
    if (!isModuleEnabledForCompany(modId, company, systemSettings)) {
      return false;
    }
    if (ceilingSet && !ceilingSet.has(perm)) {
      return false;
    }
    if (userPermSet.size > 0 && !userPermSet.has(perm)) {
      return false;
    }
    return true;
  };

  const moduleTree = [];

  for (const mod of ERP_MODULE_TREE) {
    if (mod.comingSoon) continue;
    if (filterByContext && !isSuperAdmin && mod.id === 'system_settings_admin') continue;

    const filteredSubs = [];
    for (const sub of mod.submodules || []) {
      if (filterByContext && !isSuperAdmin && sub.superAdminOnly) continue;

      const filteredFeatures = [];
      for (const feat of sub.features || []) {
        const filteredOps = (feat.operations || []).filter((opItem) => {
          // Always return Coming Soon ops flagged non-executable so UI can display them disabled
          if (opItem.comingSoon) return true;
          return isOpPermitted(opItem);
        });

        if (filteredOps.length > 0) {
          filteredFeatures.push({
            ...feat,
            operations: filteredOps.map((o) => ({
              ...o,
              allowed: o.comingSoon ? (o.opType === 'view' && (!filterByContext || isSuperAdmin || userPermSet.has(o.permissionKey))) : true,
            })),
          });
        }
      }

      if (filteredFeatures.length > 0) {
        filteredSubs.push({
          ...sub,
          features: filteredFeatures,
        });
      }
    }

    if (filteredSubs.length > 0) {
      moduleTree.push({
        ...mod,
        submodules: filteredSubs,
      });
    }
  }

  return {
    moduleTree,
  };
}

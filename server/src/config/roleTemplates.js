/**
 * Centralized Role Templates & Permission Policy for FIDS Accounting ERP.
 * Defines standard role archetypes with explicit, least-privilege permission sets.
 */

export const ROLE_TEMPLATES = [
  {
    key: 'viewer',
    name: 'Viewer',
    label: 'Viewer (Read-Only)',
    badgeColor: '#0284c7',
    badgeBg: '#e0f2fe',
    description: 'Read-only access to Dashboard, Company/Branch info, Chart of Accounts, Ledgers, Voucher Types, and Financial Reports. Cannot post or alter records.',
    permissions: [
      'companies.read',
      'accounting_groups.read',
      'ledgers.read',
      'transactions.read',
      'reports.read',
      'voucher_types.read',
      'cost_categories.read',
      'cost_centres.read',
      'vouchers.read',
    ],
  },
  {
    key: 'accountant',
    name: 'Accountant',
    label: 'Accountant (Operational Accounting)',
    badgeColor: '#16a34a',
    badgeBg: '#dcfce7',
    description: 'Operational accounting access — view all reports & masters; create & edit groups, ledgers, voucher types, and vouchers. Destructive deletions, cancellations, and administration restricted.',
    permissions: [
      'companies.read',
      'reports.read',
      'reports.export',
      'reports.print',
      'accounting_groups.read',
      'accounting_groups.create',
      'accounting_groups.update',
      'accounting_groups.delete',
      'ledgers.read',
      'ledgers.create',
      'ledgers.update',
      'ledgers.delete',
      'ledgers.export',
      'voucher_types.read',
      'voucher_types.create',
      'voucher_types.update',
      'cost_categories.read',
      'cost_categories.create',
      'cost_categories.update',
      'cost_centres.read',
      'cost_centres.create',
      'cost_centres.update',
      'vouchers.read',
      'vouchers.create',
      'vouchers.update',
      'vouchers.print',
      'transactions.read',
      'transactions.create',
      'transactions.update',
    ],
  },
  {
    key: 'sales_manager',
    name: 'Sales Manager',
    label: 'Sales Manager (Sales & Customer Accounts)',
    badgeColor: '#d97706',
    badgeBg: '#fef3c7',
    description: 'Sales and customer operations — view company profiles, customer ledgers, voucher types; post and print sales/receipt vouchers; view and export sales reports.',
    permissions: [
      'companies.read',
      'ledgers.read',
      'ledgers.export',
      'voucher_types.read',
      'vouchers.read',
      'vouchers.create',
      'vouchers.update',
      'vouchers.print',
      'reports.read',
      'reports.export',
    ],
  },
  {
    key: 'administrator',
    name: 'Administrator',
    label: 'Administrator (Company Admin)',
    badgeColor: '#7c3aed',
    badgeBg: '#f3e8ff',
    description: 'Administrative access for assigned companies and branches — manage groups, branches, masters, vouchers, and transactions within authorized company scope.',
    permissions: [
      'companies.read',
      'branches.manage',
      'users.read',
      'users.create',
      'users.update',
      'users.disable',
      'roles.read',
      'roles.create',
      'roles.update',
      'roles.delete',
      'accounting_groups.read',
      'accounting_groups.create',
      'accounting_groups.update',
      'accounting_groups.delete',
      'ledgers.read',
      'ledgers.create',
      'ledgers.update',
      'ledgers.delete',
      'ledgers.export',
      'voucher_types.read',
      'voucher_types.create',
      'voucher_types.update',
      'voucher_types.delete',
      'cost_categories.read',
      'cost_categories.create',
      'cost_categories.update',
      'cost_categories.delete',
      'cost_centres.read',
      'cost_centres.create',
      'cost_centres.update',
      'cost_centres.delete',
      'vouchers.read',
      'vouchers.create',
      'vouchers.update',
      'vouchers.delete',
      'vouchers.approve',
      'vouchers.print',
      'transactions.read',
      'transactions.create',
      'transactions.update',
      'reports.read',
      'reports.export',
      'reports.print',
    ],
  },
];

/**
 * Returns a copy of the default permissions for the specified template key or role name.
 * Falls back to least-privilege (Viewer) if unrecognized.
 */
export function getTemplatePermissions(templateKeyOrRoleName) {
  if (!templateKeyOrRoleName) {
    return [...ROLE_TEMPLATES[0].permissions]; // Viewer least-privilege default
  }

  const str = String(templateKeyOrRoleName).toLowerCase().trim();
  const normalized = str.replace(/[\s_-]+/g, '');

  if (normalized === 'administrator' || normalized === 'admin' || normalized === 'companyadmin') {
    return [...ROLE_TEMPLATES.find((t) => t.key === 'administrator').permissions];
  }
  if (normalized === 'accountant') {
    return [...ROLE_TEMPLATES.find((t) => t.key === 'accountant').permissions];
  }
  if (normalized === 'salesmanager' || normalized === 'sales') {
    return [...ROLE_TEMPLATES.find((t) => t.key === 'sales_manager').permissions];
  }
  if (normalized === 'viewer') {
    return [...ROLE_TEMPLATES.find((t) => t.key === 'viewer').permissions];
  }

  const match = ROLE_TEMPLATES.find((t) => t.key === str || t.name.toLowerCase() === str);
  if (match) {
    return [...match.permissions];
  }

  // Safe least-privilege default
  return [...ROLE_TEMPLATES[0].permissions];
}

/**
 * Detects which template a given set of permissions matches, or returns 'custom'.
 */
export function detectTemplateKey(permissions = []) {
  const permSet = new Set(permissions || []);
  for (const t of ROLE_TEMPLATES) {
    if (t.permissions.length === permSet.size && t.permissions.every((p) => permSet.has(p))) {
      return t.key;
    }
  }
  return 'custom';
}

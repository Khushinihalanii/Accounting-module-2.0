/**
 * Centralized ERP Dropdown & Accounting Option Constants
 * Single source of truth reused across Master Record backend services
 * (Employee, Buyer, Supplier, Service Provider, Sundry Debtor).
 */

export const BILL_ALLOCATION_METHODS = ['New Ref', 'Agst Ref', 'Advance', 'On Account'];

export const GST_TYPES = [
  'Regular',
  'Composition',
  'Consumer',
  'Unregistered',
  'Overseas',
  'Unknown',
];

export const GST_REQUIRED_TYPES = new Set(['Regular', 'Composition']);

export const MSME_STATUSES = ['Micro', 'Small', 'Medium'];

export const YES_NO_OPTIONS = ['Yes', 'No'];

export const PROFILE_STATUSES = ['Active', 'Inactive'];

export const ACCOUNT_TYPES = {
  EMPLOYEE: 'Employee',
  BUYER: 'Buyer',
  SUPPLIER: 'Supplier',
  SERVICE_PROVIDER: 'Service Provider',
  SUNDRY_DEBTOR: 'Sundry Debtor',
  CREDITOR: 'Creditor',
};

export const CREDITOR_PARTY_TYPES = [
  'Vendor / Supplier',
  'Service Provider',
  'Contractor',
  'Transporter',
  'Agent',
  'Utility / Government',
  'Other',
];

export const CREDITOR_ACCOUNT_SUB_TYPES = [
  'Trade Creditor',
  'Expense Creditor',
  'Capital Creditor',
  'Loan / Statutory Creditor',
  'Other',
];

export const CREDITOR_PROFILE_MAPPINGS = [
  'General Ledger',
  'Sundry Creditors',
  'Accounts Payable',
  'Direct Expenses',
  'Indirect Expenses',
  'Other',
];

export const NOMINEE_RELATIONSHIPS = [
  'Spouse',
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Other',
];

export const GODOWN_TYPES = ['Main Godown', 'Sub Godown', 'Village Godown'];

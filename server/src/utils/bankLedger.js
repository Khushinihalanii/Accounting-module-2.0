export const PARTY_ACCOUNT_TYPES = ['Customer', 'Vendor', 'Employee'];

/**
 * True when the ledger carries the number of one of the company's own bank accounts.
 * The bank details of a supplier, buyer or employee are where that party is paid, so they do not count.
 */
export function hasCompanyBankNumber(ledger, groupNames = []) {
  if (!String(ledger?.bankingDetails?.accountNumber || '').trim()) return false;
  if (PARTY_ACCOUNT_TYPES.includes(ledger.accountType)) return false;
  return !groupNames.some((name) => /^sundry (creditors|debtors)$/i.test(String(name || '').trim()));
}

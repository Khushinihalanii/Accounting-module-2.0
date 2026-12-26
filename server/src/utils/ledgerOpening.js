/**
 * Opening balance of a ledger for a report.
 *
 * A ledger's opening balance belongs to the ledger's own branch. Company-wide reports
 * include every opening balance; a branch report includes only those of ledgers assigned
 * to the selected branch(es), so one opening balance is never repeated in every branch.
 *
 * @param {object} ledger - needs `openingBalance`, `openingBalanceType`, `branch`
 * @param {{ isFiltered: boolean, branchIds: Array|null }} branchFilter - from resolveReportBranchFilter
 * @returns {{ amount: number, type: 'Dr'|'Cr', signed: number, included: boolean }}
 */
export function getLedgerOpeningForScope(ledger, branchFilter = null) {
  const type = ledger?.openingBalanceType === 'Cr' ? 'Cr' : 'Dr';
  let included = true;

  if (branchFilter?.isFiltered) {
    const ledgerBranch = ledger?.branch?._id || ledger?.branch || null;
    const wanted = (branchFilter.branchIds || []).map((id) => (id ? String(id) : null));
    included = wanted.includes(ledgerBranch ? String(ledgerBranch) : null);
  }

  const amount = included ? Math.round((Number(ledger?.openingBalance) || 0) * 100) / 100 : 0;
  return { amount, type, signed: type === 'Cr' ? -amount : amount, included };
}

export default getLedgerOpeningForScope;

/** 'Customer' for groups under Sundry Debtors, 'Vendor' for groups under Sundry Creditors (any depth), otherwise null. */
export function partyAccountType(groups, groupId) {
  let current = String(groupId || '');
  for (let depth = 0; current && depth < 20; depth++) {
    const group = groups.find((g) => String(g._id) === current);
    if (!group) return null;
    const name = String(group.name || '').trim().toLowerCase();
    if (name === 'sundry debtors') return 'Customer';
    if (name === 'sundry creditors') return 'Vendor';
    current = String(group.parent?._id || group.parent || '');
  }
  return null;
}

/** The party's own ledger, or null while it is only linked to one of its mapped general ledgers. */
export function getOwnPartyLedger(party, partyType) {
  const linked = party?.linkedLedgerId;
  if (!linked) return null;
  const ledger = typeof linked === 'object' ? linked : { _id: linked, name: '' };
  if (ledger.accountType === partyType) return ledger;
  const mapped = (party.mappedLedgerIds || []).map((l) => String(l?._id || l));
  return mapped.length && !mapped.includes(String(ledger._id)) ? ledger : null;
}

export function formatLedger(ledger) {
  return ledger?.name ? `${ledger.name}${ledger.code ? ` (${ledger.code})` : ''}` : '';
}

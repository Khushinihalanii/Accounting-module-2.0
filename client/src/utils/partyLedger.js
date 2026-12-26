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

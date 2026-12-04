/**
 * Hierarchical Chart-of-Accounts & Voucher-Aware Ledger Filtering Utilities
 * Preserves existing Tally.ERP 9 accounting rules, group hierarchy lineage,
 * and backend debit/credit restrictions without hardcoding ledger names.
 */

export const CASH_BANK_GROUP_NAMES = new Set([
  'cash-in-hand',
  'cash in hand',
  'bank accounts',
  'bank account',
  'bank od a/c',
  'bank od',
  'bank occ a/c',
  'bank occ',
]);

export function getId(ref) {
  if (!ref) return '';
  if (typeof ref === 'object') return ref._id ? String(ref._id) : '';
  return String(ref);
}

export function buildGroupMap(groups = []) {
  const map = new Map();
  if (!Array.isArray(groups)) return map;
  for (const g of groups) {
    const id = getId(g);
    if (id) map.set(id, g);
  }
  return map;
}

export function isGroupActive(group) {
  if (!group) return false;
  return group.status !== 'inactive' && group.isActive !== false;
}

export function isLedgerActive(ledger) {
  if (!ledger) return false;
  return ledger.isActive !== false && ledger.status !== 'inactive';
}

/**
 * Returns lowercase group names for groupId and all its ancestors [self, parent, ...].
 */
export function getGroupLineageNames(groupId, groupMap, ledgerGroupObj = null) {
  const names = [];
  let currId = getId(groupId);
  const visited = new Set();

  while (currId && groupMap instanceof Map && groupMap.has(currId) && !visited.has(currId)) {
    visited.add(currId);
    const grp = groupMap.get(currId);
    const gName = (grp?.name || '').trim().toLowerCase();
    if (gName) names.push(gName);
    currId = getId(grp?.parent);
  }

  if (names.length === 0 && ledgerGroupObj && typeof ledgerGroupObj === 'object') {
    const gName = (ledgerGroupObj.name || '').trim().toLowerCase();
    const pName = (ledgerGroupObj.parent?.name || '').trim().toLowerCase();
    if (gName) names.push(gName);
    if (pName) names.push(pName);
  }

  return names;
}

/**
 * Returns full human-readable breadcrumb path from root group down to groupId.
 */
export function getGroupBreadcrumb(groupId, groupMap) {
  const parts = [];
  let currId = getId(groupId);
  const visited = new Set();

  while (currId && groupMap instanceof Map && groupMap.has(currId) && !visited.has(currId)) {
    visited.add(currId);
    const grp = groupMap.get(currId);
    if (grp?.name) parts.unshift(grp.name);
    currId = getId(grp?.parent);
  }

  return parts.join(' › ');
}

/**
 * Determines if a ledger represents a Cash or Bank account.
 * Mirrors backend `isCashOrBankLedger` rules in `voucherService.js`.
 */
export function isCashOrBankLedgerDoc(ledger, groupMap) {
  if (!ledger) return false;
  if (ledger.isSystem && (ledger.name || '').trim().toLowerCase() === 'cash') {
    return true;
  }
  if (ledger.bankingDetails?.accountNumber && ledger.bankingDetails.accountNumber.trim().length > 0) {
    return true;
  }
  if (ledger.accountType === 'Bank' || ledger.accountType === 'Cash') {
    return true;
  }

  const lineage = getGroupLineageNames(
    ledger.group,
    groupMap,
    typeof ledger.group === 'object' ? ledger.group : null
  );
  return lineage.some((name) => CASH_BANK_GROUP_NAMES.has(name));
}

/**
 * Determines whether a group itself is a Cash or Bank group (by lineage).
 */
export function isCashOrBankGroupDoc(group, groupMap) {
  if (!group) return false;
  const lineage = getGroupLineageNames(group._id || group, groupMap, typeof group === 'object' ? group : null);
  return lineage.some((name) => CASH_BANK_GROUP_NAMES.has(name));
}

function lineageHasAny(lineage, patterns) {
  return lineage.some((name) => patterns.some((p) => (p instanceof RegExp ? p.test(name) : name.includes(p))));
}

function getEffectiveGroupNature(groupObj, groupMap) {
  let curr = typeof groupObj === 'object' ? groupObj : groupMap?.get(getId(groupObj));
  const visited = new Set();
  while (curr && !visited.has(getId(curr))) {
    if (curr.nature) return String(curr.nature).toLowerCase();
    visited.add(getId(curr));
    curr = groupMap?.get(getId(curr.parent));
  }
  return '';
}

/**
 * Evaluates whether a ledger is eligible for a given voucher category and Dr/Cr side.
 */
export function isLedgerAllowedForVoucherSide(ledger, rowType, category, groupMap, options = {}) {
  if (!ledger || !isLedgerActive(ledger)) return false;

  const {
    showAllGroups = false,
    currentSelectedLedgerId = '',
    oppositeSideLedgerIds = null,
  } = options;

  const ledgerId = getId(ledger);
  const isCurrent = Boolean(currentSelectedLedgerId && ledgerId === String(currentSelectedLedgerId));
  const cat = (category || '').trim().toLowerCase();
  const side = rowType === 'Cr' ? 'Cr' : 'Dr';
  const isCashBank = isCashOrBankLedgerDoc(ledger, groupMap);

  // Strict backend-enforced accounting rules (Payment, Receipt, Contra)
  if (cat === 'payment') {
    if (side === 'Dr' && isCashBank) return false;
    if (side === 'Cr' && !isCashBank) return false;
  } else if (cat === 'receipt') {
    if (side === 'Dr' && !isCashBank) return false;
    if (side === 'Cr' && isCashBank) return false;
  } else if (cat === 'contra') {
    if (!isCashBank) return false;
  }

  // Prevent selecting the exact same ledger on opposite Dr/Cr sides (self-cancelling / Contra cash-to-cash)
  if (!isCurrent && oppositeSideLedgerIds && oppositeSideLedgerIds.has(ledgerId)) {
    return false;
  }

  if (isCurrent) return true;
  if (!cat || ['payment', 'receipt', 'contra'].includes(cat) || showAllGroups) {
    return true;
  }

  const grpObj = typeof ledger.group === 'object' ? ledger.group : groupMap?.get(getId(ledger.group));
  const lineage = getGroupLineageNames(ledger.group, groupMap, grpObj);
  const nature = getEffectiveGroupNature(grpObj, groupMap);
  const accType = String(ledger.accountType || '').toLowerCase();

  if (cat === 'journal') {
    // Standard Journal adjusts non-cash/bank accounts
    return !isCashBank;
  }

  if (cat === 'sales') {
    if (side === 'Dr') {
      if (lineageHasAny(lineage, ['purchase account', 'sales account', 'direct income', 'direct expense'])) {
        return false;
      }
      return (
        accType === 'customer' ||
        nature === 'assets' ||
        isCashBank ||
        lineageHasAny(lineage, ['sundry debtor', 'current asset', 'fixed asset', 'duties', 'indirect expense'])
      );
    }
    // Sales Cr: Sales Accounts, Direct/Indirect Incomes, Duties & Taxes, Liabilities, Round-off
    if (isCashBank || lineageHasAny(lineage, ['purchase account', 'direct expense', 'sundry debtor', 'sundry creditor'])) {
      return false;
    }
    return (
      nature === 'income' ||
      lineageHasAny(lineage, ['sales account', 'direct income', 'indirect income', 'duties', 'current liabilit', 'indirect expense'])
    );
  }

  if (cat === 'credit note') {
    if (side === 'Dr') {
      return (
        nature === 'income' ||
        lineageHasAny(lineage, ['sales account', 'direct income', 'indirect income', 'duties', 'indirect expense'])
      );
    }
    return (
      accType === 'customer' ||
      nature === 'assets' ||
      isCashBank ||
      lineageHasAny(lineage, ['sundry debtor', 'current asset'])
    );
  }

  if (cat === 'purchase') {
    if (side === 'Dr') {
      if (isCashBank || lineageHasAny(lineage, ['sales account', 'direct income', 'indirect income', 'sundry creditor', 'sundry debtor'])) {
        return false;
      }
      return (
        nature === 'expenses' ||
        lineageHasAny(lineage, ['purchase account', 'direct expense', 'indirect expense', 'duties', 'fixed asset', 'current asset'])
      );
    }
    // Purchase Cr: Vendors / Creditors / Liabilities / Cash & Bank / Statutory deductions (TDS)
    if (lineageHasAny(lineage, ['sales account', 'purchase account', 'direct expense', 'sundry debtor'])) {
      return false;
    }
    return (
      accType === 'vendor' ||
      nature === 'liabilities' ||
      isCashBank ||
      lineageHasAny(lineage, ['sundry creditor', 'current liabilit', 'loan', 'duties', 'indirect income'])
    );
  }

  if (cat === 'debit note') {
    if (side === 'Dr') {
      return (
        accType === 'vendor' ||
        nature === 'liabilities' ||
        isCashBank ||
        lineageHasAny(lineage, ['sundry creditor', 'current liabilit', 'loan'])
      );
    }
    return (
      nature === 'expenses' ||
      lineageHasAny(lineage, ['purchase account', 'direct expense', 'indirect expense', 'duties', 'indirect income'])
    );
  }

  return true;
}

/**
 * Evaluates whether a group (as a standalone node or parent container) is structurally
 * relevant to the given voucher category and Dr/Cr side.
 */
export function isGroupRelevantForVoucherSide(group, rowType, category, groupMap, descendantCashBankCount = 0, showAllGroups = false) {
  if (!isGroupActive(group)) return false;

  const cat = (category || '').trim().toLowerCase();
  const side = rowType === 'Cr' ? 'Cr' : 'Dr';
  const isCashBankGrp = isCashOrBankGroupDoc(group, groupMap);

  if (cat === 'contra' || (cat === 'payment' && side === 'Cr') || (cat === 'receipt' && side === 'Dr')) {
    return isCashBankGrp || descendantCashBankCount > 0;
  }

  if ((cat === 'payment' && side === 'Dr') || (cat === 'receipt' && side === 'Cr')) {
    return !isCashBankGrp;
  }

  if (showAllGroups || !cat) return true;

  if (cat === 'journal') {
    return !isCashBankGrp;
  }

  const lineage = getGroupLineageNames(group._id, groupMap, group);
  const nature = getEffectiveGroupNature(group, groupMap);

  if (cat === 'sales') {
    if (side === 'Dr') {
      if (lineageHasAny(lineage, ['purchase account', 'sales account', 'direct income', 'direct expense'])) {
        return false;
      }
      return (
        nature === 'assets' ||
        isCashBankGrp ||
        lineageHasAny(lineage, ['sundry debtor', 'current asset', 'fixed asset', 'duties', 'indirect expense'])
      );
    }
    if (isCashBankGrp || lineageHasAny(lineage, ['purchase account', 'direct expense', 'sundry debtor', 'sundry creditor'])) {
      return false;
    }
    return (
      nature === 'income' ||
      lineageHasAny(lineage, ['sales account', 'direct income', 'indirect income', 'duties', 'current liabilit', 'indirect expense'])
    );
  }

  if (cat === 'credit note') {
    if (side === 'Dr') {
      return (
        nature === 'income' ||
        lineageHasAny(lineage, ['sales account', 'direct income', 'indirect income', 'duties', 'indirect expense'])
      );
    }
    return nature === 'assets' || isCashBankGrp || lineageHasAny(lineage, ['sundry debtor', 'current asset']);
  }

  if (cat === 'purchase') {
    if (side === 'Dr') {
      if (isCashBankGrp || lineageHasAny(lineage, ['sales account', 'direct income', 'indirect income', 'sundry creditor', 'sundry debtor'])) {
        return false;
      }
      return (
        nature === 'expenses' ||
        lineageHasAny(lineage, ['purchase account', 'direct expense', 'indirect expense', 'duties', 'fixed asset', 'current asset'])
      );
    }
    if (lineageHasAny(lineage, ['sales account', 'purchase account', 'direct expense', 'sundry debtor'])) {
      return false;
    }
    return (
      nature === 'liabilities' ||
      isCashBankGrp ||
      lineageHasAny(lineage, ['sundry creditor', 'current liabilit', 'loan', 'duties', 'indirect income'])
    );
  }

  if (cat === 'debit note') {
    if (side === 'Dr') {
      return nature === 'liabilities' || isCashBankGrp || lineageHasAny(lineage, ['sundry creditor', 'current liabilit', 'loan']);
    }
    return nature === 'expenses' || lineageHasAny(lineage, ['purchase account', 'direct expense', 'indirect expense', 'duties', 'indirect income']);
  }

  return true;
}

/**
 * Collects all descendant group IDs (including self) as strings.
 */
export function collectDescendantGroupIds(groupId, childrenMap) {
  const result = new Set();
  const rootId = getId(groupId);
  if (!rootId) return result;
  result.add(rootId);
  const queue = [rootId];
  while (queue.length > 0) {
    const curr = queue.shift();
    const children = childrenMap.get(curr) || [];
    for (const child of children) {
      const cId = getId(child);
      if (cId && !result.has(cId)) {
        result.add(cId);
        queue.push(cId);
      }
    }
  }
  return result;
}

/**
 * Builds hierarchically ordered group dropdown options from Chart of Accounts groups,
 * showing parent-child indentation, full parent lineage for search, and eligible ledger counts.
 */
export function buildHierarchicalGroupOptions(groups = [], ledgers = [], config = {}) {
  const {
    rowType = 'Dr',
    category = '',
    showAllGroups = false,
    currentGroupId = '',
    currentSelectedLedgerId = '',
    oppositeSideLedgerIds = null,
    hideEmptyGroups = false,
    filterGroupFn = null,
    filterLedgerFn = null,
  } = config;

  const activeGroups = (Array.isArray(groups) ? groups : []).filter((g) => isGroupActive(g));
  const groupMap = buildGroupMap(activeGroups);

  // Build adjacency lists (orphaned parents become root nodes)
  const childrenMap = new Map();
  const roots = [];
  for (const g of activeGroups) {
    const gId = getId(g);
    const parentId = getId(g.parent);
    if (parentId && groupMap.has(parentId) && parentId !== gId) {
      if (!childrenMap.has(parentId)) childrenMap.set(parentId, []);
      childrenMap.get(parentId).push(g);
    } else {
      roots.push(g);
    }
  }

  const sortByName = (a, b) => (a.name || '').localeCompare(b.name || '');
  roots.sort(sortByName);
  for (const list of childrenMap.values()) {
    list.sort(sortByName);
  }

  // Count eligible ledgers directly in each group
  const directEligibleCount = new Map();
  const directCashBankCount = new Map();

  for (const l of Array.isArray(ledgers) ? ledgers : []) {
    if (!isLedgerActive(l)) continue;
    const lGroupId = getId(l.group);
    if (!lGroupId) continue;

    if (isCashOrBankLedgerDoc(l, groupMap)) {
      directCashBankCount.set(lGroupId, (directCashBankCount.get(lGroupId) || 0) + 1);
    }

    const allowed = category
      ? isLedgerAllowedForVoucherSide(l, rowType, category, groupMap, {
          showAllGroups,
          currentSelectedLedgerId,
          oppositeSideLedgerIds,
        })
      : typeof filterLedgerFn === 'function'
      ? filterLedgerFn(l)
      : true;

    if (allowed) {
      directEligibleCount.set(lGroupId, (directEligibleCount.get(lGroupId) || 0) + 1);
    }
  }

  const subtreeEligibleCount = new Map();
  const subtreeCashBankCount = new Map();
  const hasAnySubgroup = new Set();

  function computeSubtreeCounts(gId, seen = new Set()) {
    if (subtreeEligibleCount.has(gId)) return subtreeEligibleCount.get(gId);
    if (seen.has(gId)) return 0;
    seen.add(gId);

    const children = childrenMap.get(gId) || [];
    if (children.length > 0) hasAnySubgroup.add(gId);

    let total = directEligibleCount.get(gId) || 0;
    let cashTotal = directCashBankCount.get(gId) || 0;

    for (const child of children) {
      const cId = getId(child);
      total += computeSubtreeCounts(cId, seen);
      cashTotal += subtreeCashBankCount.get(cId) || 0;
    }

    subtreeEligibleCount.set(gId, total);
    subtreeCashBankCount.set(gId, cashTotal);
    return total;
  }

  for (const g of activeGroups) {
    computeSubtreeCounts(getId(g));
  }

  const options = [];

  function walk(node, depth, ancestors) {
    const gId = getId(node);
    const totalEligible = subtreeEligibleCount.get(gId) || 0;
    const cashSubCount = subtreeCashBankCount.get(gId) || 0;
    const isCurrentSelected = Boolean(currentGroupId && gId === String(currentGroupId));

    let eligible = true;
    if (typeof filterGroupFn === 'function') {
      eligible = filterGroupFn(node);
    } else if (category) {
      eligible = isGroupRelevantForVoucherSide(node, rowType, category, groupMap, cashSubCount, showAllGroups);
    }

    // For strict Cash/Bank voucher sides (Payment Cr, Receipt Dr, Contra), only show parent containers
    // if they actually contain at least 1 eligible Cash/Bank ledger in their subtree
    const cat = (category || '').trim().toLowerCase();
    const strictCashSide =
      cat === 'contra' ||
      (cat === 'payment' && rowType === 'Cr') ||
      (cat === 'receipt' && rowType === 'Dr');

    const passesCountCheck =
      isCurrentSelected ||
      (!hideEmptyGroups && !strictCashSide) ||
      totalEligible > 0;

    if ((eligible && passesCountCheck) || isCurrentSelected) {
      const prefix = depth > 0 ? `${'  '.repeat(depth)}↳ ` : '';
      const parentContext = ancestors.length > 0 ? ancestors[ancestors.length - 1].name : node.nature || '';
      const countText = Array.isArray(ledgers) && ledgers.length > 0 ? ` • ${totalEligible}` : '';
      const subgroupBadge = hasAnySubgroup.has(gId) ? ' [Group]' : '';

      options.push({
        value: gId,
        label: `${prefix}${node.name}${parentContext ? ` (${parentContext})` : ''}${countText}`,
        searchText: `${node.name} ${node.code || ''} ${node.nature || ''} ${ancestors.map((a) => a.name).join(' ')}${subgroupBadge}`,
        groupName: node.name,
        depth,
        hasSubgroups: hasAnySubgroup.has(gId),
        eligibleCount: totalEligible,
        nature: node.nature,
        breadcrumb: [...ancestors.map((a) => a.name), node.name].join(' › '),
        raw: node,
      });
    }

    const children = childrenMap.get(gId) || [];
    const nextAncestors = [...ancestors, node];
    for (const child of children) {
      walk(child, depth + 1, nextAncestors);
    }
  }

  for (const root of roots) {
    walk(root, 0, []);
  }

  return options;
}

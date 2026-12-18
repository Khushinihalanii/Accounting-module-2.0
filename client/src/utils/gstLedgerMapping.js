/**
 * Helpers for extracting, filtering, sorting, and auto-mapping
 * GST / Duties & Taxes ledgers in GST Configuration forms.
 */

export const GST_LEDGER_SLOTS = [
  { key: 'outputCgstLedgerId', direction: 'output', taxComponent: 'cgst', label: 'Output CGST' },
  { key: 'outputSgstLedgerId', direction: 'output', taxComponent: 'sgst', label: 'Output SGST' },
  { key: 'outputIgstLedgerId', direction: 'output', taxComponent: 'igst', label: 'Output IGST' },
  { key: 'inputCgstLedgerId', direction: 'input', taxComponent: 'cgst', label: 'Input CGST' },
  { key: 'inputSgstLedgerId', direction: 'input', taxComponent: 'sgst', label: 'Input SGST' },
  { key: 'inputIgstLedgerId', direction: 'input', taxComponent: 'igst', label: 'Input IGST' },
];

const EXCLUDED_ACCOUNT_TYPES = new Set(['Customer', 'Vendor', 'Bank', 'Cash', 'Employee']);

const EXCLUDED_GROUP_PATTERN =
  /\b(purchase|sales|expense|expenses|income|incomes|debtor|debtors|creditor|creditors|cash|bank|fixed\s*asset|stock|inventory|capital|loan)\b/i;

const EXCLUDED_TAX_SUBTYPES = new Set(['goods', 'services', 'tds', 'tcs']);
const GST_DUTY_SUBTYPES = new Set(['cgst', 'sgst', 'igst', 'utgst', 'ugst', 'cess']);

/**
 * Normalizes ledger API responses whether unwrapped by apiRequest (`{ ledgers, total, stats }`)
 * or wrapped (`{ success, data: { ledgers } }`) or a raw array.
 */
export function extractLedgersFromResponse(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.ledgers)) return res.ledgers;
  if (Array.isArray(res?.data?.ledgers)) return res.data.ledgers;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

/**
 * Normalizes GST configuration list API responses across unwrapped and wrapped shapes.
 */
export function extractGstConfigsFromResponse(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.gstConfigurations)) return res.gstConfigurations;
  if (Array.isArray(res?.data?.gstConfigurations)) return res.data.gstConfigurations;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function getGroupNames(ledger) {
  return [
    ledger?.group?.name,
    ledger?.group?.parent?.name,
    ledger?.groupName,
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
}

function isLedgerActive(ledger) {
  if (!ledger) return false;
  if (ledger.isActive === false) return false;
  if (typeof ledger.status === 'string' && ledger.status.toLowerCase() === 'inactive') {
    return false;
  }
  return true;
}

function matchesBranchScope(ledger, branchId) {
  if (!branchId || branchId === 'all') return true;
  const ledgerBranchId = ledger?.branch?._id || ledger?.branch;
  // Company-wide ledgers (branch: null) are valid across all branches of the company
  if (!ledgerBranchId) return true;
  return String(ledgerBranchId) === String(branchId);
}

function inferGstDirection(ledger) {
  const text = `${ledger?.name || ''} ${ledger?.alias || ''} ${ledger?.code || ''}`.toLowerCase();
  const isOutputText =
    /\b(output|outward|payable)\b/i.test(text) || /^out[-_\s]/i.test(ledger?.code || '');
  const isInputText =
    /\b(input|inward|itc|receivable|credit)\b/i.test(text) || /^in[-_\s]/i.test(ledger?.code || '');

  if (isInputText && !isOutputText) return 'input';
  if (isOutputText && !isInputText) return 'output';

  // Fallback to Dr/Cr balance nature ONLY for neutral Duties & Taxes GST ledgers
  const balType = String(ledger?.openingBalanceType || '').toLowerCase();
  if (balType === 'dr') return 'input';
  if (balType === 'cr') return 'output';
  return '';
}

function inferGstComponent(ledger) {
  const subtype = String(ledger?.taxDetails?.taxSubtype || '').trim().toLowerCase();
  if (subtype === 'cgst' || subtype === 'sgst' || subtype === 'igst' || subtype === 'utgst' || subtype === 'ugst') {
    return subtype === 'utgst' || subtype === 'ugst' ? 'sgst' : subtype;
  }

  const text = `${ledger?.name || ''} ${ledger?.alias || ''} ${ledger?.code || ''}`.toLowerCase();
  if (/\bcgst\b|cgst/i.test(text)) return 'cgst';
  if (/\b(sgst|utgst|ugst)\b|sgst/i.test(text)) return 'sgst';
  if (/\bigst\b|igst/i.test(text)) return 'igst';
  return '';
}

/**
 * Determines whether a ledger is a genuine Duties & Taxes GST tax duty ledger
 * (excluding Purchase, Sales, Expense, Party, Bank, Cash, Goods/Services, and TDS/TCS ledgers).
 */
export function isEligibleGstLedger(ledger, { branchId = '', preserveIds = [] } = {}) {
  if (!ledger?._id) return false;

  const ledgerId = String(ledger._id);
  const preservedSet = new Set((preserveIds || []).filter(Boolean).map(String));
  if (preservedSet.has(ledgerId)) {
    return true;
  }

  if (!isLedgerActive(ledger)) return false;
  if (!matchesBranchScope(ledger, branchId)) return false;

  if (EXCLUDED_ACCOUNT_TYPES.has(ledger.accountType)) {
    return false;
  }

  const groupNames = getGroupNames(ledger);
  const inDutiesGroup = groupNames.some((name) => name.includes('duties'));
  const inExcludedGroup =
    !inDutiesGroup && groupNames.some((name) => EXCLUDED_GROUP_PATTERN.test(name));
  if (inExcludedGroup) {
    return false;
  }

  const taxType = String(ledger?.taxDetails?.taxType || '').trim().toUpperCase();
  const taxSubtype = String(ledger?.taxDetails?.taxSubtype || '').trim().toLowerCase();
  const text = `${ledger.name || ''} ${ledger.alias || ''} ${ledger.code || ''}`.toLowerCase();

  // Exclude non-GST tax ledgers (TDS / TCS) and Goods/Services purchase/sales ledgers
  if (taxType === 'TDS' || taxType === 'TCS') return false;
  if (EXCLUDED_TAX_SUBTYPES.has(taxSubtype)) return false;
  if (/\b(tds|tcs)\b/i.test(text) && !/\b(cgst|sgst|igst|gst)\b/i.test(text)) {
    return false;
  }

  const hasExplicitGstDutySubtype =
    taxType === 'GST' && GST_DUTY_SUBTYPES.has(taxSubtype);
  const hasGstDutyKeyword = /\b(cgst|sgst|igst|utgst|ugst)\b|in-?(cgst|sgst|igst)|out-?(cgst|sgst|igst)/i.test(
    text
  );

  // Must belong to Duties & Taxes group (and look like a tax/GST ledger) OR carry explicit GST duty tax metadata
  if (inDutiesGroup) {
    return hasExplicitGstDutySubtype || hasGstDutyKeyword || taxType === 'GST' || /\bgst\b/i.test(text);
  }

  const groupNature = String(ledger?.group?.nature || '').toLowerCase();
  const nonTradingGroup = !groupNature || groupNature === 'liabilities' || groupNature === 'assets';
  return nonTradingGroup && (hasExplicitGstDutySubtype || (taxType === 'GST' && hasGstDutyKeyword));
}

/**
 * Filters active GST / Duties & Taxes ledgers compatible with the selected branch
 * while preserving any IDs already saved on an edited configuration.
 */
export function filterEligibleGstLedgers(ledgers = [], options = {}) {
  if (!Array.isArray(ledgers)) return [];
  return ledgers.filter((ledger) => isEligibleGstLedger(ledger, options));
}

/**
 * Checks whether a ledger is eligible for a specific GST dropdown slot
 * (enforces Input vs Output direction separation and component match).
 */
export function isLedgerEligibleForSlot(ledger, slot, { preserveId = '' } = {}) {
  if (!ledger?._id || !slot) return false;
  if (preserveId && String(ledger._id) === String(preserveId)) return true;

  const dir = inferGstDirection(ledger);
  if (dir && dir !== slot.direction) {
    return false;
  }

  const comp = inferGstComponent(ledger);
  if (comp && comp !== slot.taxComponent) {
    return false;
  }

  // If neither direction nor component could be inferred, require GST metadata match
  return Boolean(dir === slot.direction);
}

function scoreLedgerForSlot(ledger, slot) {
  if (!ledger || !slot) return 100;
  const dir = inferGstDirection(ledger);
  const comp = inferGstComponent(ledger);

  if (dir === slot.direction && comp === slot.taxComponent) return 0;
  if (dir === slot.direction && !comp) return 1;
  if (!dir && comp === slot.taxComponent) return 2;
  return 3;
}

/**
 * Returns ONLY eligible Input or Output GST ledgers appropriate for the given dropdown slot,
 * ordered with exact component matches first.
 */
export function getGstLedgersForSlot(eligibleLedgers = [], slotKey = '', currentValue = '') {
  const slot = GST_LEDGER_SLOTS.find((s) => s.key === slotKey);
  if (!Array.isArray(eligibleLedgers)) return [];
  if (!slot) {
    return [...eligibleLedgers].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }

  const slotLedgers = eligibleLedgers.filter((ledger) =>
    isLedgerEligibleForSlot(ledger, slot, { preserveId: currentValue })
  );

  return slotLedgers.sort((a, b) => {
    const diff = scoreLedgerForSlot(a, slot) - scoreLedgerForSlot(b, slot);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

/**
 * Finds the single best matching ledger ID for a specific GST slot (or '' if no strict match exists).
 */
export function findBestGstLedgerId(eligibleLedgers = [], slotKey = '') {
  const slot = GST_LEDGER_SLOTS.find((s) => s.key === slotKey);
  if (!slot || !Array.isArray(eligibleLedgers) || eligibleLedgers.length === 0) {
    return '';
  }

  const candidates = getGstLedgersForSlot(eligibleLedgers, slotKey);
  const exact = candidates.find((ledger) => scoreLedgerForSlot(ledger, slot) === 0);
  return exact?._id ? String(exact._id) : '';
}

/**
 * Populates the six GST ledger ID slots from eligible ledgers without overwriting
 * existing selections unless `overwrite` is true.
 */
export function autoMapGstLedgers(eligibleLedgers = [], currentMappings = {}, { overwrite = false } = {}) {
  const next = { ...currentMappings };

  for (const slot of GST_LEDGER_SLOTS) {
    const existing = next[slot.key] ? String(next[slot.key]) : '';
    if (existing && !overwrite) continue;
    const matchedId = findBestGstLedgerId(eligibleLedgers, slot.key);
    if (matchedId) {
      next[slot.key] = matchedId;
    }
  }

  return next;
}

/**
 * Automatically fills any GST mapping slot that has no value selected yet when
 * exactly one eligible ledger exists for that slot (never overwrites existing selections).
 */
export function syncSingleOptionGstMappings(eligibleLedgers = [], currentMappings = {}) {
  let changed = false;
  const next = { ...currentMappings };

  for (const slot of GST_LEDGER_SLOTS) {
    const existing = next[slot.key] ? String(next[slot.key]) : '';
    if (existing) continue;
    const options = getGstLedgersForSlot(eligibleLedgers, slot.key, existing);
    if (options.length === 1 && options[0]?._id) {
      next[slot.key] = String(options[0]._id);
      changed = true;
    }
  }

  return changed ? next : currentMappings;
}

/**
 * Resolves the UI display state ('empty' | 'single' | 'multiple') and selected ledger metadata
 * for a single GST mapping slot.
 */
export function resolveGstSlotMappingState(
  eligibleLedgers = [],
  slotKey = '',
  currentValue = '',
  fallbackLedger = null
) {
  const slot = GST_LEDGER_SLOTS.find((s) => s.key === slotKey) || {
    key: slotKey,
    label: slotKey,
    direction: '',
    taxComponent: '',
  };
  const selectedId = currentValue ? String(currentValue) : '';
  const options = getGstLedgersForSlot(eligibleLedgers, slotKey, selectedId);

  let mode = 'empty';
  if (options.length === 1) {
    mode = 'single';
  } else if (options.length > 1) {
    mode = 'multiple';
  }

  const effectiveId = selectedId || (mode === 'single' && options[0]?._id ? String(options[0]._id) : '');
  const matchedLedger =
    options.find((l) => String(l._id) === effectiveId) ||
    (fallbackLedger && typeof fallbackLedger === 'object' && String(fallbackLedger._id || '') === effectiveId
      ? fallbackLedger
      : null);

  return {
    ...slot,
    options,
    mode,
    selectedId: effectiveId,
    selectedLedger: matchedLedger,
  };
}


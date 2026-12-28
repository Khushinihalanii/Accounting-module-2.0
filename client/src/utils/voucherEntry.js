import { listVouchers, postVoucher } from '../api/vouchers.js';
import { formatINR } from './currency.js';

/** Voucher categories that are recorded for reference only and never reach the books. */
const PROVISIONAL_CATEGORIES = ['memorandum', 'reversing journal'];

export const SELECT_BRANCH_MESSAGE =
  'Select a branch at the top of the page first. Vouchers cannot be saved in "All Branches" view.';

/** What the user may do with the voucher on the form (a new one, a loaded draft or a loaded final voucher). */
export function voucherRights(hasPermission, { voucherId, status }) {
  const locked = Boolean(voucherId) && status !== 'draft';
  const canDraft = !locked && hasPermission(voucherId ? 'vouchers.update' : 'vouchers.create');
  return {
    locked,
    canDraft,
    canPost: canDraft && hasPermission('vouchers.post'),
    canRemove:
      Boolean(voucherId) &&
      ((status === 'draft' && hasPermission('vouchers.delete')) ||
        (status === 'posted' && hasPermission('vouchers.cancel'))),
    canCorrect:
      hasPermission('vouchers.update') &&
      (hasPermission('vouchers.cancel') || hasPermission('vouchers.reverse')) &&
      hasPermission('vouchers.post'),
    lockReason: locked
      ? `This voucher is ${status} and cannot be changed here.`
      : `You do not have permission to ${voucherId ? 'change' : 'create'} vouchers.`,
  };
}

export const INVALID_AMOUNT_MESSAGE = 'An amount on the form is not valid. Correct it first.';

/** True while an AmountInput on the page holds text that is not a usable amount. */
export const hasInvalidAmount = () =>
  Boolean(document.querySelector('[data-amount-input][aria-invalid="true"]:not(:disabled)'));

/** Why the form cannot be saved right now, or '' when it can. */
export function saveBlockReason({ rights, post, needsBranch, rows, allocation }) {
  if (!rights.canDraft) return rights.lockReason;
  if (post && !rights.canPost) return 'You do not have permission to post vouchers. Save it as a draft instead.';
  if (needsBranch) return SELECT_BRANCH_MESSAGE;
  if (hasInvalidAmount()) return INVALID_AMOUNT_MESSAGE;
  // A draft may still be waiting for its bills to be chosen
  return findIncompleteRow(rows) || (post && allocation?.blockReason) || '';
}

/** Credit limit, budget and negative cash warnings that came back with a saved voucher, as one text. */
export function saveWarnings(result) {
  const credit = (result?.creditLimitWarnings || result?.voucher?.creditLimitWarnings || []).map(
    (w) =>
      `Credit limit of ${w.ledgerName} exceeded by ${formatINR(w.exceededAmount)} (limit ${formatINR(w.creditLimit)}, outstanding now ${formatINR(w.projectedOutstanding)}).`
  );
  const budget = (result?.budgetWarnings || result?.voucher?.budgetWarnings || []).map((w) => w.message);
  const cash = (result?.cashWarnings || result?.voucher?.cashWarnings || []).map((w) => w.message);
  return [...credit, ...budget, ...cash].filter(Boolean).join(' ');
}

export function isProvisionalVoucherType(voucherType) {
  return PROVISIONAL_CATEGORIES.includes(String(voucherType?.category || '').trim().toLowerCase());
}

/** One key per filled form: the server refuses a second voucher with the same key. */
export function newIdempotencyKey(prefix = 'voucher') {
  const unique =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${unique}`;
}

/** Party name, or the first ledger that is not cash or bank when no party was recorded. */
export function voucherPartyName(voucher) {
  if (voucher?.party?.name) return voucher.party.name;
  const entries = Array.isArray(voucher?.entries) ? voucher.entries : [];
  const other = entries.find((e) => e.ledger?.name && !/cash|bank/i.test(e.ledger.group?.name || ''));
  return other?.ledger?.name || entries.find((e) => e.ledger?.name)?.ledger.name || '';
}

/** "Receipt #4, Ravi Traders, ₹77.00" */
export function describeVoucher(voucher) {
  if (!voucher) return 'this voucher';
  return [
    `${voucher.voucherType?.name || 'Voucher'} #${voucher.voucherNumber || '-'}`,
    voucherPartyName(voucher),
    formatINR(voucher.totalDebit || 0),
  ]
    .filter(Boolean)
    .join(', ');
}

/** Free text match used by the "view vouchers" windows of the entry pages. */
export function matchesVoucherSearch(voucher, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return [
    voucher.voucherNumber,
    voucher.referenceNumber,
    voucher.instrumentNumber,
    voucher.creditNoteNumber,
    voucher.debitNoteNumber,
    voucher.referenceType,
    voucher.payFavour,
    voucher.narration,
    voucher.party?.name,
    ...(voucher.entries || []).map((e) => e.ledger?.name),
  ].some((text) => String(text || '').toLowerCase().includes(q));
}

const touchesGroup = (voucher, pattern) =>
  (voucher.entries || []).some((e) => pattern.test(e.ledger?.group?.name || ''));

/**
 * Vouchers a transaction page may open: only its own category and, for cash/bank pages,
 * not those settled purely through the other kind of account.
 */
export async function listPageVouchers(companyId, voucherTypes, { category, account, branchId, search }) {
  const own = voucherTypes.filter((vt) => vt.category === category);
  const lists = await Promise.all(
    own.map(async (vt) => {
      const res = await listVouchers(companyId, { voucherType: vt._id, branchId, search, limit: 200 });
      return res?.vouchers || res?.data?.vouchers || [];
    })
  );
  const mine = { cash: /cash/i, bank: /bank/i }[account];
  const other = { cash: /bank/i, bank: /cash/i }[account];
  return lists
    .flat()
    .filter((v) => !account || touchesGroup(v, mine) || !touchesGroup(v, other))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}

/** Posts a draft; a user who may override credit limits is asked for the reason when one is exceeded. */
export async function postDraftVoucher(companyId, voucherId, canOverrideCredit) {
  try {
    return await postVoucher(companyId, voucherId);
  } catch (err) {
    if (err.code !== 'CREDIT_LIMIT_EXCEEDED' || !canOverrideCredit || isOverrideSwitchedOff(err.message)) throw err;
    const reason = window.prompt(
      `${err.message}\n\nType the reason for posting above the limit, or press Cancel to keep the draft:`
    );
    if (!reason?.trim()) throw err;
    return postVoucher(companyId, voucherId, { overrideCreditLimit: true, overrideReason: reason.trim() });
  }
}

export const isOverrideSwitchedOff = (message) => /switched off for this party/i.test(message || '');

/** Returns the reason typed by the user, or null when nothing should be cancelled. */
export function askCancelReason(label) {
  const reason = window.prompt(
    `Cancel ${label}?\nIts ledger entries will be reversed and this cannot be undone.\n\nType the reason for cancelling:`
  );
  if (reason === null) return null;
  if (reason.trim().length < 3) {
    window.alert('A reason of at least 3 characters is needed. Nothing was cancelled.');
    return null;
  }
  return reason.trim();
}

/** Message for the first row that is only half filled, or null when every row is complete or blank. */
export function findIncompleteRow(rows) {
  if (!rows.some((r) => Number(r.debit) || Number(r.credit))) return 'Select the account heads and enter the amounts first.';
  const index = rows.findIndex(
    (r) => Boolean(r.ledgerId) !== Number(r.type === 'Dr' ? r.debit : r.credit) > 0
  );
  if (index === -1) return null;
  return rows[index].ledgerId
    ? `Row ${index + 1}: enter a valid amount greater than zero, or delete the row.`
    : `Row ${index + 1}: select an account head for the amount entered.`;
}

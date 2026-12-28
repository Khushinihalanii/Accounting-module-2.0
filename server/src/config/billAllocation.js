/**
 * Single source of truth for every Bill Allocation field in the ERP
 * (masters, payment / receipt / journal / note vouchers, invoices and bills).
 *
 * client/src/utils/billAllocation.js mirrors these values; a test keeps the two in step.
 */

export const BILL_ALLOCATION = Object.freeze({
  AGAINST_BILL: 'Against Bill',
  ADVANCE: 'Advance',
  ON_ACCOUNT: 'On Account',
});

/** The only three options offered to users, in display order. */
export const BILL_ALLOCATION_METHODS = Object.freeze([
  BILL_ALLOCATION.AGAINST_BILL,
  BILL_ALLOCATION.ADVANCE,
  BILL_ALLOCATION.ON_ACCOUNT,
]);

/** Vouchers without any party settlement (expenses, contra, invoices) carry no allocation. */
export const NO_ALLOCATION = 'None';

/** Settles the oldest open bills first. Kept for older API callers; a draft keeps the name until it is posted. */
export const AUTO_FIFO = 'Auto (FIFO)';

/**
 * Names used before the options were standardised. Old records keep them (no data migration);
 * they are still accepted as input and mean the standard option on the right.
 */
export const LEGACY_BILL_ALLOCATION = Object.freeze({
  'New Ref': BILL_ALLOCATION.AGAINST_BILL,
  'Agst Ref': BILL_ALLOCATION.AGAINST_BILL,
  'Bill-to-Bill': BILL_ALLOCATION.AGAINST_BILL,
  'On Account (FIFO)': BILL_ALLOCATION.ON_ACCOUNT,
});

/** Values a stored document may hold: the three options plus what older records already contain. */
export const STORED_BILL_ALLOCATION_VALUES = Object.freeze([
  ...BILL_ALLOCATION_METHODS,
  ...Object.keys(LEGACY_BILL_ALLOCATION),
  AUTO_FIFO,
]);

export function isStandardBillAllocation(value) {
  return BILL_ALLOCATION_METHODS.includes(value);
}

/**
 * Turn an old name into the standard option. Standard and unknown values come back unchanged,
 * so the caller's own validation still refuses anything that is not one of the three.
 */
export function normalizeBillAllocationMethod(value) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  return Object.hasOwn(LEGACY_BILL_ALLOCATION, text) ? LEGACY_BILL_ALLOCATION[text] : text;
}

/** Bill allocation of an invoice or bill document. Blank means Against Bill. */
export function resolveInvoiceAllocation(value, fallback = BILL_ALLOCATION.AGAINST_BILL) {
  const method =
    normalizeBillAllocationMethod(value) ||
    normalizeBillAllocationMethod(fallback) ||
    BILL_ALLOCATION.AGAINST_BILL;
  if (!isStandardBillAllocation(method)) {
    const err = new Error(`Bill Allocation must be one of: ${BILL_ALLOCATION_METHODS.join(', ')}.`);
    err.code = 'INVALID_ALLOCATION_METHOD';
    err.statusCode = 400;
    throw err;
  }
  return method;
}

/** How money that is not yet matched to a bill is shown in reports: 'Advance' or 'On Account'. */
export function unadjustedAmountType({ allocationMethod, referenceType, isOpening } = {}) {
  if (allocationMethod === BILL_ALLOCATION.ADVANCE) return BILL_ALLOCATION.ADVANCE;
  if (isStandardBillAllocation(allocationMethod)) return BILL_ALLOCATION.ON_ACCOUNT;
  return isOpening || referenceType === 'ADVANCE TO SUPPLIER' ? BILL_ALLOCATION.ADVANCE : BILL_ALLOCATION.ON_ACCOUNT;
}

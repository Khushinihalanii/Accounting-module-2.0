/**
 * Bill Allocation options shared by every form, list and report.
 * Mirrors server/src/config/billAllocation.js; a test keeps the two in step.
 */

export const BILL_ALLOCATION = Object.freeze({
  AGAINST_BILL: 'Against Bill',
  ADVANCE: 'Advance',
  ON_ACCOUNT: 'On Account',
});

export const BILL_ALLOCATION_METHODS = Object.freeze([
  BILL_ALLOCATION.AGAINST_BILL,
  BILL_ALLOCATION.ADVANCE,
  BILL_ALLOCATION.ON_ACCOUNT,
]);

export const NO_ALLOCATION = 'None';

/** Names found on records saved before the options were standardised. */
export const LEGACY_BILL_ALLOCATION = Object.freeze({
  'New Ref': BILL_ALLOCATION.AGAINST_BILL,
  'Agst Ref': BILL_ALLOCATION.AGAINST_BILL,
  'Bill-to-Bill': BILL_ALLOCATION.AGAINST_BILL,
  'On Account (FIFO)': BILL_ALLOCATION.ON_ACCOUNT,
});

/** Standard name of a saved value: one of the three options, or '' when nothing was chosen. */
export function billAllocationLabel(value, hasBills = false) {
  const text = String(value ?? '').trim();
  if (text === 'Auto (FIFO)') return hasBills ? BILL_ALLOCATION.AGAINST_BILL : BILL_ALLOCATION.ON_ACCOUNT;
  const label = LEGACY_BILL_ALLOCATION[text] || text;
  return BILL_ALLOCATION_METHODS.includes(label) ? label : '';
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const isBillSelectable = (bill) => !bill.isPaymentHold && round2(bill.remainingAmount) > 0;

/** Spread an amount over the open bills, oldest first. Returns { [bill.id]: amount }. */
export function fillOldestFirst(bills, amount, upToDate = '') {
  const limit = upToDate ? new Date(`${upToDate}T23:59:59.999`) : null;
  const filled = {};
  let left = round2(amount);
  const sorted = [...bills]
    .filter((bill) => isBillSelectable(bill) && !(limit && new Date(bill.billDate) > limit))
    .sort((a, b) => new Date(a.billDate) - new Date(b.billDate));
  for (const bill of sorted) {
    if (left <= 0) break;
    const part = round2(Math.min(left, bill.remainingAmount));
    filled[bill.id] = part;
    left = round2(left - part);
  }
  return filled;
}

const allocationRow = (bill, amount) => {
  const outstanding = round2(bill.remainingAmount);
  return {
    billId: bill.id,
    billVoucher: bill.voucherId || null,
    billReference: bill.billReference || bill.voucherNumber || '',
    billDate: bill.billDate,
    dueDate: bill.dueDate,
    originalAmount: bill.originalAmount,
    previousOutstanding: outstanding,
    allocatedAmount: amount,
    remainingOutstanding: Math.max(0, round2(outstanding - amount)),
    isOpening: Boolean(bill.isOpening),
  };
};

/**
 * What a voucher form sends to the server, plus `blockReason`: why it cannot be posted yet.
 * @param {string} method - one of BILL_ALLOCATION_METHODS, or NO_ALLOCATION
 * @param {Object} amounts - { [bill.id]: amount typed }
 */
export function buildAllocation({ method, bills = [], amounts = {}, voucherAmount = 0 }) {
  const total = round2(voucherAmount);
  const base = { allocationMethod: method, billAllocations: [], advanceAdjustments: [], totalAllocated: 0 };
  if (method !== BILL_ALLOCATION.AGAINST_BILL) {
    return { ...base, unallocatedAmount: total, blockReason: '' };
  }

  const rows = bills
    .filter((bill) => Number(amounts[bill.id]) > 0)
    .map((bill) => allocationRow(bill, round2(amounts[bill.id])));
  const allocated = round2(rows.reduce((sum, row) => sum + row.allocatedAmount, 0));
  const tooMuch = rows.find((row) => row.allocatedAmount > row.previousOutstanding + 0.005);

  let blockReason = '';
  if (rows.length === 0) {
    blockReason = 'Select at least one outstanding bill for "Against Bill", or choose "Advance" or "On Account".';
  } else if (tooMuch) {
    blockReason = `Amount for bill ${tooMuch.billReference} is more than its outstanding of ₹${tooMuch.previousOutstanding.toFixed(2)}.`;
  } else if (allocated > total + 0.005) {
    blockReason = `Total set against bills (₹${allocated.toFixed(2)}) is more than the voucher amount (₹${total.toFixed(2)}).`;
  }
  return {
    ...base,
    billAllocations: rows,
    totalAllocated: allocated,
    unallocatedAmount: Math.max(0, round2(total - allocated)),
    blockReason,
  };
}

/**
 * Smart Debit-Credit Balancing Utilities for ERP Voucher Forms
 */

/**
 * Safely parses string/number to a floating point number.
 * Removes commas, spaces, and currency symbols.
 */
export function parseAmount(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (!val) return 0;
  const cleaned = String(val).replace(/,/g, '').trim();
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

export const MAX_AMOUNT = 1e12;

const stripAmount = (val) => String(val ?? '').replace(/[₹\s]/g, '');

/**
 * Why a typed amount cannot be used, or '' when it is blank or valid.
 * Accepts Indian and western comma grouping ("1,25,000.50", "125,000.50").
 */
export function amountProblem(val) {
  const text = stripAmount(val);
  if (!text) return '';
  if (/\.\d{3,}$/.test(text)) return 'Only two decimal places (paise) are allowed.';
  if (!/^(\d+|\d{1,3}(,\d{2,3})*,\d{3})?(\.\d{0,2})?$/.test(text) || text === '.') {
    return 'Enter a positive amount, for example 1,250.75.';
  }
  return Number(text.replace(/,/g, '')) > MAX_AMOUNT ? 'Amount cannot be more than ₹1,00,000 crore.' : '';
}

/** The typed amount as a plain number string, or '' when it cannot be used. */
export function cleanAmount(val) {
  return amountProblem(val) ? '' : stripAmount(val).replace(/,/g, '');
}

/**
 * Formats a number to 2 decimal places as a string without trailing unnecessary characters.
 */
export function formatAmount(val) {
  const num = parseAmount(val);
  return num > 0 ? (Math.round(num * 100) / 100).toFixed(2) : '';
}

/**
 * Computes totalDebit, totalCredit, difference, and isBalanced with 0.005 epsilon.
 */
export function calculateVoucherTotals(rows = []) {
  let totalDebit = 0;
  let totalCredit = 0;

  for (const r of rows) {
    const d = parseAmount(r.debit);
    const c = parseAmount(r.credit);
    if (r.type === 'Dr') {
      totalDebit += d;
    } else if (r.type === 'Cr') {
      totalCredit += c;
    } else {
      // In case type was not explicitly set or inferred
      if (d > 0) totalDebit += d;
      else if (c > 0) totalCredit += c;
    }
  }

  totalDebit = Math.round(totalDebit * 100) / 100;
  totalCredit = Math.round(totalCredit * 100) / 100;
  const difference = Math.round(Math.abs(totalDebit - totalCredit) * 100) / 100;
  const isBalanced = totalDebit > 0 && totalCredit > 0 && difference < 0.005;

  return {
    totalDebit,
    totalCredit,
    difference,
    isBalanced,
  };
}

/**
 * Computes difference from existing rows and provides pre-populated defaults
 * for adding a new row or setting up an auto-balancing counterpart.
 */
export function getBalancingRowDefaults(rows = [], preferredType = null) {
  let totalDebit = 0;
  let totalCredit = 0;

  for (const r of rows) {
    const d = parseAmount(r.debit);
    const c = parseAmount(r.credit);
    if (r.type === 'Dr') totalDebit += d;
    else if (r.type === 'Cr') totalCredit += c;
    else {
      if (d > 0) totalDebit += d;
      else if (c > 0) totalCredit += c;
    }
  }

  totalDebit = Math.round(totalDebit * 100) / 100;
  totalCredit = Math.round(totalCredit * 100) / 100;
  const diff = Math.round(Math.abs(totalDebit - totalCredit) * 100) / 100;

  let type = preferredType;
  let amountStr = '';

  if (diff > 0.005) {
    if (totalDebit > totalCredit) {
      type = 'Cr';
      amountStr = diff.toFixed(2);
    } else {
      type = 'Dr';
      amountStr = diff.toFixed(2);
    }
  } else if (!type) {
    const lastRow = rows[rows.length - 1];
    type = lastRow?.type === 'Dr' ? 'Cr' : 'Dr';
  }

  return {
    type: type || 'Cr',
    debit: type === 'Dr' ? amountStr : '',
    credit: type === 'Cr' ? amountStr : '',
    isAutoBalanced: Boolean(amountStr),
    amount: amountStr,
    difference: diff,
  };
}

/**
 * Intelligently balances rows when an amount is typed into a debit or credit field.
 * Handles:
 * - 2-row standard transactions: typing in Dr row 0 balances Cr row 1 (and vice-versa).
 * - Multi-row transactions: adjusts counterpart row if it was auto-balanced or untouched,
 *   while preserving manually entered rows.
 */
export function applySmartAutoBalance(rows, changedIndex, field, newAmountStr) {
  const cleanStr = cleanAmount(newAmountStr);
  const updated = rows.map((r) => ({ ...r }));
  const target = updated[changedIndex];
  if (!target) return rows;

  const newNum = parseAmount(cleanStr);
  const rowType = field === 'debit' ? 'Dr' : 'Cr';

  // Mark modified target row as explicitly manual
  target.type = rowType;
  target.debit = field === 'debit' ? cleanStr : '';
  target.credit = field === 'credit' ? cleanStr : '';
  target.isManual = true;
  target.isAutoBalanced = false;

  // Scenario 1: Exactly 2 rows (Most common ERP transaction)
  if (updated.length === 2) {
    const otherIndex = changedIndex === 0 ? 1 : 0;
    const counterpart = updated[otherIndex];
    const counterpartField = field === 'debit' ? 'credit' : 'debit';
    const counterpartType = field === 'debit' ? 'Cr' : 'Dr';

    // Auto-balance if counterpart is not locked by a manual entry or if counterpart was previously auto-balanced
    if (!counterpart.isManual || counterpart.isAutoBalanced || !counterpart[counterpartField] || parseAmount(counterpart[counterpartField]) === 0) {
      counterpart.type = counterpartType;
      counterpart[counterpartField] = cleanStr;
      counterpart[field] = '';
      counterpart.isAutoBalanced = newNum > 0;
      counterpart.isManual = false;
    }
    return updated;
  }

  // Scenario 2: Multi-row transactions (> 2 rows)
  const oppositeType = rowType === 'Dr' ? 'Cr' : 'Dr';
  const oppositeField = rowType === 'Dr' ? 'credit' : 'debit';

  // Find counterpart row candidate: first check if any opposite row was previously auto-balanced
  let targetCounterpartIdx = updated.findIndex(
    (r, idx) => idx !== changedIndex && r.type === oppositeType && r.isAutoBalanced
  );

  // If none was auto-balanced, find if there is exactly one empty opposite row
  if (targetCounterpartIdx === -1) {
    const emptyOppositeIdxs = updated
      .map((r, idx) => ({ r, idx }))
      .filter(({ r, idx }) => idx !== changedIndex && r.type === oppositeType && parseAmount(r[oppositeField]) === 0);
    if (emptyOppositeIdxs.length === 1) {
      targetCounterpartIdx = emptyOppositeIdxs[0].idx;
    }
  }

  // If a suitable counterpart row is found, adjust its amount to balance the voucher
  if (targetCounterpartIdx !== -1) {
    let sumDr = 0;
    let sumCr = 0;
    updated.forEach((r, idx) => {
      if (idx === targetCounterpartIdx) return;
      if (r.type === 'Dr') sumDr += parseAmount(r.debit);
      else if (r.type === 'Cr') sumCr += parseAmount(r.credit);
    });

    const neededDiff = rowType === 'Dr' ? sumDr - sumCr : sumCr - sumDr;
    if (neededDiff > 0) {
      const counterpart = updated[targetCounterpartIdx];
      counterpart.type = oppositeType;
      counterpart[oppositeField] = (Math.round(neededDiff * 100) / 100).toFixed(2);
      counterpart[field] = '';
      counterpart.isAutoBalanced = true;
      counterpart.isManual = false;
    }
  }

  return updated;
}

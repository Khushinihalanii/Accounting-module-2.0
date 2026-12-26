/** Largest single amount accepted. Above this, paise can no longer be stored exactly. */
export const MAX_MONEY = 1e12;

export function roundMoney(value) {
  const n = Number(value) || 0;
  const rounded = Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  return n < 0 ? -rounded : rounded;
}

/**
 * Reads an amount typed by a person or found in a file.
 * Accepts numbers and strings such as "1250.75", "1,250.75", "1,25,000" and "₹ 500".
 * Blank values return `blank` (default 0). Anything that is not clearly an amount returns NaN.
 */
export function parseMoney(value, { blank = 0 } = {}) {
  if (value === undefined || value === null) return blank;
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;

  const text = value.replace(/₹|\s/g, '');
  if (text === '') return blank;
  if (!/^[+-]?(\d+|\d{1,3}(,\d{2,3})*,\d{3})?(\.\d+)?$/.test(text) || !/\d/.test(text)) return NaN;
  return Number(text.replace(/,/g, ''));
}

/** parseMoney + range check + rounding to paise; throws a 400 error with a readable message. */
export function requireMoney(value, label = 'Amount', { blank = 0, allowNegative = false } = {}) {
  const amount = parseMoney(value, { blank });
  let message = '';
  if (Number.isNaN(amount)) message = `${label} must be a valid number.`;
  else if (!allowNegative && amount < 0) message = `${label} cannot be negative.`;
  else if (Math.abs(amount) > MAX_MONEY) message = `${label} is too large.`;
  if (message) {
    const err = new Error(message);
    err.code = 'INVALID_AMOUNT';
    err.statusCode = 400;
    throw err;
  }
  return roundMoney(amount);
}

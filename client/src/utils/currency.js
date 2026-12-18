/**
 * Central Currency & Number Formatting Utility for FIDS Accounting ERP.
 * Standardized on Indian Rupee (₹) and Indian Numbering System (en-IN).
 */

export const DEFAULT_CURRENCY = 'INR';
export const DEFAULT_CURRENCY_SYMBOL = '₹';
export const DEFAULT_LOCALE = 'en-IN';

/**
 * Format an amount into standard Indian Rupee notation (e.g., ₹7,500.00, ₹1,50,000.00).
 *
 * @param {number|string} amount - The numeric or string amount to format
 * @param {object} [options]
 * @param {string} [options.symbol='₹'] - The currency symbol to prepend (if showSymbol is true)
 * @param {boolean} [options.showSymbol=true] - Whether to prepend the currency symbol
 * @param {number} [options.decimals=2] - Minimum and maximum fraction digits
 * @param {boolean} [options.allowNegative=true] - Whether to preserve negative signs
 * @returns {string} Formatted currency string
 */
export function formatCurrency(amount, options = {}) {
  const {
    symbol = DEFAULT_CURRENCY_SYMBOL,
    showSymbol = true,
    decimals = 2,
  } = options;

  const num = Number(amount);
  if (isNaN(num)) {
    return showSymbol ? `${symbol}0.00` : '0.00';
  }

  const formatted = new Intl.NumberFormat(DEFAULT_LOCALE, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);

  return showSymbol ? `${symbol}${formatted}` : formatted;
}

/**
 * Formats an amount using a Company's configured base currency symbol & decimal precision.
 */
export function formatCompanyCurrency(amount, company = null, options = {}) {
  const symbol = company?.currencySymbol || DEFAULT_CURRENCY_SYMBOL;
  const decimals =
    options.decimals !== undefined
      ? options.decimals
      : Number.isInteger(Number(company?.decimalPlaces))
        ? Number(company.decimalPlaces)
        : 2;
  const showSymbol = options.showSymbol !== undefined ? options.showSymbol : true;
  const num = Number(amount);
  const safeNum = Number.isFinite(num) ? num : 0;
  const formatted = new Intl.NumberFormat(DEFAULT_LOCALE, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safeNum));
  const sign = safeNum < 0 ? '-' : '';
  if (!showSymbol) return `${sign}${formatted}`;
  const spacer = company?.addSpaceBetweenAmountAndSymbol === true && options.compact ? ' ' : '';
  if (company?.suffixSymbolToAmount) {
    return `${sign}${formatted} ${symbol}`;
  }
  return `${sign}${symbol}${spacer}${formatted}`;
}

/**
 * Convenience helper to format in INR with symbol (₹)
 */
export function formatINR(amount, decimals = 2) {
  return formatCurrency(amount, { symbol: DEFAULT_CURRENCY_SYMBOL, showSymbol: true, decimals });
}

/**
 * Parse an input string into a valid number or return 0
 */
export function parseCurrencyInput(value) {
  if (typeof value === 'number') return value;
  if (!value) return 0;
  // Remove currency symbol, commas, and whitespace
  const sanitized = String(value).replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(sanitized);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * voucherUtils.js
 * Shared display helpers for voucher types across the FIDS Accounting ERP UI.
 */

/**
 * Returns a clean, non-redundant display label for a voucher type.
 *
 * Standard types where name === category (e.g. "Payment (Payment)") are shown
 * as just the name. Custom types that differ from their parent category (e.g.
 * "Feed Supplier Payment" under "Payment") show "Name — Category" so the user
 * still understands the accounting nature without duplication.
 *
 * @param {{ name?: string, category?: string }} vt - Voucher type object
 * @param {{ showCategory?: boolean }} [opts] - Options
 *   showCategory: when true, always append "— Category" for custom types
 * @returns {string}
 */
export function getVoucherDisplayLabel(vt, opts = {}) {
  if (!vt) return '';
  const name = (vt.name || '').trim();
  const category = (vt.category || '').trim();

  if (!name) return category || '';
  if (!category) return name;

  // If name and category are identical (case-insensitive), show only name
  if (name.toLowerCase() === category.toLowerCase()) return name;

  // For custom types, optionally append the category for context
  if (opts.showCategory) return `${name} — ${category}`;

  return name;
}

/**
 * Returns a short category label suitable for badges.
 * For standard types (name === category) returns just the name.
 * For custom types returns the category for the badge colour lookup.
 *
 * @param {{ name?: string, category?: string }} vt
 * @returns {string}
 */
export function getVoucherCategoryLabel(vt) {
  if (!vt) return '';
  return (vt.category || vt.name || '').trim();
}

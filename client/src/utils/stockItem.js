/** Item Master form rules shared by the list, the form and the GRN screen. The server checks everything again. */

export const YES_NO_FIELDS = [
  ['expiryRequired', 'Exp. Date'],
  ['lotRequired', 'Lot Required'],
  ['nature', 'Nature'],
];

export const CHECKBOX_FIELDS = [
  ['isInventoryItem', 'Inventory Item'],
  ['isPurchaseItem', 'Purchase Item'],
  ['isSalesItem', 'Sales Item'],
  ['visualInspection', 'Visual Inspection'],
  ['qualityInspection', 'Quality Inspection'],
  ['weighment', 'Weighment'],
  ['cashPurchase', 'Cash Purchase'],
];

/** Items saved before these three fields existed count as "yes". */
const USAGE_FIELDS = ['isInventoryItem', 'isPurchaseItem', 'isSalesItem'];
const TEXT_FIELDS = ['name', 'partNo', 'specification', 'itemType', 'itemClass', 'itemGroup', 'hsnCode'];
const REFERENCE_FIELDS = ['parentItem', 'category', 'uomLargest', 'uomSmallest', 'uomPurchase', 'uom', 'defaultWarehouse'];
const NUMBER_FIELDS = ['uomRelation', 'gstRate', 'standardPurchaseRate', 'standardSellingRate'];

export const itemFlag = (item, field) => (USAGE_FIELDS.includes(field) ? item?.[field] !== false : Boolean(item?.[field]));

/** Items that can be received from a supplier into stock. */
export const canReceiveItem = (item) => itemFlag(item, 'isInventoryItem') && itemFlag(item, 'isPurchaseItem');

export function itemToForm(item = null) {
  const form = { status: item?.status || 'active' };
  TEXT_FIELDS.forEach((field) => (form[field] = item?.[field] || ''));
  REFERENCE_FIELDS.forEach((field) => (form[field] = item?.[field]?._id || item?.[field] || ''));
  NUMBER_FIELDS.forEach((field) => (form[field] = item?.[field] === undefined || item?.[field] === null ? '' : String(item[field])));
  [...YES_NO_FIELDS, ...CHECKBOX_FIELDS].forEach(([field]) => (form[field] = itemFlag(item, field)));
  // Without a conversion the purchase unit always follows the stock unit
  if (!form.uomLargest) form.uomPurchase = '';
  return form;
}

const isEmpty = (value) => String(value ?? '').trim() === '';
const isAmount = (value) => Number.isFinite(Number(value)) && Number(value) >= 0;

/**
 * Changing the largest or smallest unit: the purchase and stock units must stay one of the two. `standardOf(a, b)` gives
 * the conversion of the UOM Master, or null; it fills the relation and is taken out again with the units.
 */
export function withUnits(form, changes, { keepStockUnit = false, standardOf = () => null } = {}) {
  const next = { ...form, ...changes };
  const { uomLargest: largest, uomSmallest: smallest } = next;
  if (largest && smallest) {
    const fits = (unit) => !unit || unit === largest || unit === smallest;
    if (!fits(next.uomPurchase)) next.uomPurchase = '';
    if (!fits(next.uom) && !keepStockUnit) next.uom = '';
    const standard = standardOf(largest, smallest);
    if (largest === smallest) next.uomRelation = '1';
    else if (standard !== null) next.uomRelation = String(standard);
    else if (form.uomLargest === form.uomSmallest || standardOf(form.uomLargest, form.uomSmallest) !== null) next.uomRelation = '';
  } else if (!largest && !smallest) {
    next.uomRelation = '';
    next.uomPurchase = '';
  }
  return next;
}

export function validateItemForm(form) {
  const errors = {};
  if (isEmpty(form.name)) errors.name = 'Enter the item name.';
  if (!form.category) errors.category = 'Select the category.';
  if (!form.uom) errors.uom = 'Select the stock unit.';

  const { uomLargest: largest, uomSmallest: smallest } = form;
  if (largest && !smallest) errors.uomSmallest = 'Select the smallest unit too.';
  if (smallest && !largest) errors.uomLargest = 'Select the largest unit too.';
  if (largest && smallest) {
    if (isEmpty(form.uomRelation) || !(Number(form.uomRelation) > 0) || !Number.isFinite(Number(form.uomRelation))) {
      errors.uomRelation = 'Enter a number greater than zero.';
    } else if (largest === smallest && Number(form.uomRelation) !== 1) {
      errors.uomRelation = 'Must be 1 for the same unit.';
    }
    if (form.uom && ![largest, smallest].includes(form.uom)) errors.uom = 'Must be the largest or the smallest unit.';
  }

  if (isEmpty(form.gstRate)) errors.gstRate = 'Enter the GST rate; 0 if exempt.';
  else if (!isAmount(form.gstRate) || Number(form.gstRate) > 100) errors.gstRate = 'Enter a rate from 0 to 100.';
  for (const field of ['standardPurchaseRate', 'standardSellingRate']) {
    if (!isEmpty(form[field]) && !isAmount(form[field])) errors[field] = 'Enter zero or a positive number.';
  }
  return errors;
}

export function itemPayload(form) {
  const body = { status: form.status };
  TEXT_FIELDS.forEach((field) => (body[field] = form[field].trim()));
  REFERENCE_FIELDS.forEach((field) => (body[field] = form[field] || null));
  [...YES_NO_FIELDS, ...CHECKBOX_FIELDS].forEach(([field]) => (body[field] = form[field]));
  body.uomRelation = isEmpty(form.uomRelation) ? null : Number(form.uomRelation);
  body.gstRate = Number(form.gstRate);
  body.standardPurchaseRate = Number(form.standardPurchaseRate) || 0;
  body.standardSellingRate = Number(form.standardSellingRate) || 0;
  return body;
}

/** Active records, plus the one the item already uses even if it is inactive now. */
export function selectableRecords(records, current) {
  const id = current?._id || current;
  const list = records.filter((r) => r.status !== 'inactive' || r._id === id);
  return current?._id && !list.some((r) => r._id === current._id) ? [...list, current] : list;
}

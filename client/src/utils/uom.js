import { selectableRecords } from './stockItem.js';

/** UOM Master form rules and standard conversions. The server checks everything again (`server/src/utils/uomConversion.js`). */

const idOf = (record) => record?._id || record || '';
const isEmpty = (value) => String(value ?? '').trim() === '';

export const uomLabel = (uom) => (uom ? `${uom.name} (${uom.symbol})` : '');

export function uomToForm(uom = null) {
  const places = Number(uom?.decimalPlaces) || 0;
  return {
    name: uom?.name || '',
    symbol: uom?.symbol || '',
    uomType: uom?.uomType || '',
    description: uom?.description || '',
    status: uom?.status || 'active',
    baseUom: idOf(uom?.baseUom),
    conversionFactor: uom?.conversionFactor ? String(uom.conversionFactor) : '',
    allowDecimal: places > 0,
    decimalPlaces: places > 0 ? String(places) : '',
  };
}

export function validateUomForm(form) {
  const errors = {};
  if (isEmpty(form.name)) errors.name = 'Enter the UOM name.';
  if (isEmpty(form.symbol)) errors.symbol = 'Enter the short name or symbol.';
  if (!form.uomType) errors.uomType = 'Select the UOM type.';
  const factor = isEmpty(form.conversionFactor) ? NaN : Number(form.conversionFactor);
  if (form.baseUom && !(factor > 0 && Number.isFinite(factor))) errors.conversionFactor = 'Enter a number greater than zero.';
  if (form.allowDecimal && !['1', '2', '3', '4'].includes(form.decimalPlaces)) errors.decimalPlaces = 'Select 1 to 4.';
  return errors;
}

export function uomPayload(form) {
  return {
    name: form.name.trim(),
    symbol: form.symbol.trim(),
    uomType: form.uomType,
    description: form.description.trim(),
    status: form.status,
    baseUom: form.baseUom || null,
    conversionFactor: form.baseUom ? Number(form.conversionFactor) : null,
    decimalPlaces: form.allowDecimal ? Number(form.decimalPlaces) : 0,
  };
}

/** The unit itself and every base above it, each with how many of that base one unit holds. */
function basesOf(uoms, id) {
  const bases = new Map();
  let factor = 1;
  let next = id;
  while (next && !bases.has(next)) {
    bases.set(next, factor);
    const uom = uoms.find((u) => u._id === next);
    factor *= Number(uom?.conversionFactor) || 0;
    next = idOf(uom?.baseUom);
  }
  return bases;
}

/** How many `toId` make one `fromId`, or null when the UOM Master has no conversion between them. */
export function standardFactor(uoms, fromId, toId) {
  if (!fromId || !toId) return null;
  const to = basesOf(uoms, toId);
  for (const [id, factor] of basesOf(uoms, fromId)) {
    if (to.has(id)) return Number((factor / to.get(id)).toPrecision(12));
  }
  return null;
}

/** Units that can be the base of `uom` (null = a new one): active, same type, and not already converting into it. */
export function baseChoices(uoms, uomType, uom = null) {
  if (!uomType) return [];
  const sameType = (u) => u.uomType === uomType;
  const fits = uoms.filter((u) => sameType(u) && !(uom && basesOf(uoms, u._id).has(uom._id)));
  const current = uoms.find((u) => u._id === idOf(uom?.baseUom));
  return selectableRecords(fits, current && sameType(current) ? current : null);
}

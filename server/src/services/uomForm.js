import { CONVERTIBLE_UOM_TYPES, UOM_TYPES } from '../config/uomTypes.js';
import StockItem from '../models/StockItem.js';
import UnitOfMeasurement from '../models/UnitOfMeasurement.js';
import { cleanName } from '../utils/textInput.js';
import { convertsInto, relationProblem, unitMap } from '../utils/uomConversion.js';
import { itemError, readReference } from './stockItemForm.js';

const isEmpty = (value) => value === undefined || value === null || value === '';

function readNumber(value) {
  return ['string', 'number'].includes(typeof value) && String(value).trim() !== '' ? Number(value) : NaN;
}

/** A changed conversion must not contradict the UOM Relation that items already have between two units. */
async function assertItemsStillAgree(companyId, before, after) {
  const items = await StockItem.find({ company: companyId, uomLargest: { $ne: null }, uomSmallest: { $ne: null } })
    .select('name code uomLargest uomSmallest uomRelation')
    .lean();
  for (const item of items) {
    const problem = (units) => relationProblem(units, item.uomLargest, item.uomSmallest, item.uomRelation);
    if (problem(after) && !problem(before)) {
      throw itemError(
        `Item "${item.name}" (${item.code}) uses these units with UOM Relation ${item.uomRelation}, which would no longer fit. ${problem(after)}`,
        409,
        'UOM_CONVERSION_IN_USE'
      );
    }
  }
}

/** 1 of this unit = `conversionFactor` of the base unit. Both are set or both are empty. */
async function readConversion(companyId, data, uomType, existing) {
  const baseUom =
    data.baseUom !== undefined
      ? await readReference(UnitOfMeasurement, companyId, data.baseUom, 'Base UOM', existing?.baseUom)
      : existing?.baseUom || null;

  let conversionFactor = null;
  if (!baseUom) {
    if (!isEmpty(data.conversionFactor)) throw itemError('Select the Base UOM for the Conversion Factor.');
  } else {
    const value = data.conversionFactor !== undefined ? data.conversionFactor : existing?.conversionFactor;
    if (isEmpty(value)) throw itemError('Enter the Conversion Factor for the Base UOM.');
    conversionFactor = readNumber(value);
    if (!Number.isFinite(conversionFactor) || conversionFactor <= 0) {
      throw itemError('Conversion Factor must be a number greater than zero.');
    }
  }

  const units = unitMap(
    await UnitOfMeasurement.find({ company: companyId }).select('name symbol uomType baseUom conversionFactor').lean()
  );

  if (baseUom) {
    if (!uomType) throw itemError('Select the UOM Type before setting a conversion.');
    if (!CONVERTIBLE_UOM_TYPES.includes(uomType)) {
      throw itemError(
        `A ${uomType} unit has no conversion that is the same for every item. Set it in the Stock Item Master (UOM Relation).`,
        400,
        'UOM_NOT_CONVERTIBLE'
      );
    }
    const base = units.get(String(baseUom));
    if (base.uomType !== uomType) {
      throw itemError(
        `${uomType} cannot be converted into ${base.name} (${base.uomType || 'no UOM Type set'}): both units need the same UOM Type.`,
        400,
        'UOM_TYPE_MISMATCH'
      );
    }
    if (existing && convertsInto(units, baseUom, existing._id)) {
      throw itemError(`${base.name} is this unit or already converts into it. Conversions cannot go in a circle.`, 400, 'UOM_LOOP');
    }
  }

  if (existing) {
    const id = String(existing._id);
    const child = [...units.values()].find((unit) => String(unit.baseUom) === id && unit.uomType !== uomType);
    if (child) {
      throw itemError(`UOM Type cannot be changed: ${child.name} (${child.symbol}) converts into this unit.`, 409, 'UOM_TYPE_IN_USE');
    }
    const after = new Map(units).set(id, { ...units.get(id), uomType, baseUom, conversionFactor });
    await assertItemsStillAgree(companyId, units, after);
  }

  return { baseUom, conversionFactor };
}

/** Reads and checks the UOM form. Only the fields that were sent are returned, so a partial update stays partial. */
export async function readUomForm(companyId, data, existing = null) {
  const changes = {};
  const isNew = !existing;

  for (const [field, label, max] of [['name', 'UOM name', 50], ['symbol', 'UOM symbol', 20]]) {
    if (!isNew && data[field] === undefined) continue;
    const text = cleanName(data[field], label);
    if (!text) throw itemError(`${label} is required.`);
    if (text.length > max) throw itemError(`${label} cannot exceed ${max} characters.`);
    changes[field] = field === 'symbol' ? text.toUpperCase() : text;
  }

  // Optional here because units saved before this field existed, and the default units, may not have it
  if (data.uomType !== undefined) {
    const uomType = cleanName(data.uomType, 'UOM Type');
    if (uomType && !UOM_TYPES.includes(uomType)) throw itemError(`"${uomType}" is not an allowed UOM Type.`, 400, 'OPTION_NOT_ALLOWED');
    changes.uomType = uomType;
  }

  if (data.description !== undefined) {
    const description = data.description === null ? '' : data.description;
    if (typeof description !== 'string') throw itemError('Description must be text.');
    if (description.trim().length > 300) throw itemError('Description cannot exceed 300 characters.');
    changes.description = description.trim();
  }

  if (data.status !== undefined) {
    if (!['active', 'inactive'].includes(data.status)) throw itemError('Status must be Active or Inactive.');
    changes.status = data.status;
  }

  // 0 = no decimals allowed
  if (data.decimalPlaces !== undefined) {
    const places = isEmpty(data.decimalPlaces) ? 0 : readNumber(data.decimalPlaces);
    if (!Number.isInteger(places) || places < 0 || places > 4) throw itemError('Decimal Precision must be a whole number from 0 to 4.');
    changes.decimalPlaces = places;
  }

  if (['uomType', 'baseUom', 'conversionFactor'].some((field) => data[field] !== undefined)) {
    const uomType = changes.uomType !== undefined ? changes.uomType : existing?.uomType || '';
    Object.assign(changes, await readConversion(companyId, data, uomType, existing));
  }

  return changes;
}

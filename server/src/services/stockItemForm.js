import mongoose from 'mongoose';
import { STOCK_ITEM_OPTIONS } from '../config/stockItemOptions.js';
import ItemCategory from '../models/ItemCategory.js';
import StockItem from '../models/StockItem.js';
import UnitOfMeasurement from '../models/UnitOfMeasurement.js';
import Warehouse from '../models/Warehouse.js';
import { cleanName } from '../utils/textInput.js';
import { relationProblem, unitMap } from '../utils/uomConversion.js';

/** Reads and checks the Item Master form. Only the fields that were sent are returned, so a partial update stays partial. */

const TEXT_FIELDS = {
  partNo: ['Part No.', 60],
  specification: ['Item Specification', 500],
  hsnCode: ['HSN/SAC Code', 20],
};

const OPTION_FIELDS = { itemType: 'Item Type', itemClass: 'Class', itemGroup: 'Item Group' };

const FLAG_FIELDS = {
  isInventoryItem: 'Inventory Item',
  isPurchaseItem: 'Purchase Item',
  isSalesItem: 'Sales Item',
  expiryRequired: 'Exp. Date',
  lotRequired: 'Lot Required',
  nature: 'Nature',
  visualInspection: 'Visual Inspection',
  qualityInspection: 'Quality Inspection',
  weighment: 'Weighment',
  cashPurchase: 'Cash Purchase',
};

const NUMBER_FIELDS = {
  gstRate: ['GST rate', 100],
  standardPurchaseRate: ['Purchase rate'],
  standardSellingRate: ['Selling rate'],
};

const UOM_FIELDS = {
  uomLargest: 'UOM (Largest Unit)',
  uomSmallest: 'UOM (Smallest Unit)',
  uomPurchase: 'UOM Purchase',
  uom: 'UOM Stock',
};

export function itemError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

const isEmpty = (value) => value === undefined || value === null || value === '';
const sameId = (a, b) => Boolean(a && b) && String(a) === String(b);

/** The record must be in this company, and active unless it is the one already in use (`currentId`). */
export async function readReference(Model, companyId, value, label, currentId) {
  if (isEmpty(value)) return null;
  const id = typeof value === 'object' && value._id ? value._id : value;
  if (!['string', 'object'].includes(typeof id) || !mongoose.Types.ObjectId.isValid(String(id))) {
    throw itemError(`Select a valid ${label}.`);
  }
  const record = await Model.findOne({ _id: String(id), company: companyId }).select('name status').lean();
  if (!record) throw itemError(`The selected ${label} was not found in this company.`, 404, 'REFERENCE_NOT_FOUND');
  if (record.status === 'inactive' && !sameId(record._id, currentId)) {
    throw itemError(`${label} "${record.name}" is inactive.`, 400, 'REFERENCE_INACTIVE');
  }
  return record._id;
}

/** An item cannot be its own parent, directly or through other items. */
async function assertNoParentLoop(companyId, itemId, parentId) {
  const seen = new Set();
  let next = parentId;
  while (next && !seen.has(String(next))) {
    if (sameId(next, itemId)) throw itemError('Parent Item cannot be the item itself or one of its child items.');
    seen.add(String(next));
    next = (await StockItem.findOne({ _id: next, company: companyId }).select('parentItem').lean())?.parentItem;
  }
}

/**
 * UOM Relation = how many smallest units make one largest unit. It is the only conversion the item has, so the
 * purchase and stock units must be one of those two units, or the same unit when no conversion is set.
 */
function readUnits(data, changes, existing) {
  const now = (field) => (changes[field] !== undefined ? changes[field] : existing?.[field] || null);
  const largest = now('uomLargest');
  const smallest = now('uomSmallest');
  const stock = now('uom');

  if (Boolean(largest) !== Boolean(smallest)) {
    throw itemError('Select both UOM (Largest Unit) and UOM (Smallest Unit), or leave both empty.');
  }
  // Without a purchase unit of its own, the item is bought in its stock unit
  let purchase = now('uomPurchase');
  if (!purchase || (!largest && data.uomPurchase === undefined)) purchase = stock;

  let relation = data.uomRelation !== undefined ? data.uomRelation : existing?.uomRelation;
  if (!largest) {
    if (!isEmpty(data.uomRelation)) throw itemError('UOM Relation needs a largest and a smallest unit.');
    relation = null;
  } else {
    if (typeof relation === 'boolean' || typeof relation === 'object') relation = null;
    if (sameId(largest, smallest) && isEmpty(relation)) relation = 1;
    if (isEmpty(relation)) throw itemError('Enter the UOM Relation between the largest and the smallest unit.');
    relation = Number(relation);
    if (!Number.isFinite(relation) || relation <= 0) throw itemError('UOM Relation must be a number greater than zero.');
    if (sameId(largest, smallest) && relation !== 1) {
      throw itemError('UOM Relation must be 1 when the largest and the smallest unit are the same.');
    }
  }

  for (const [unit, label] of [[purchase, 'UOM Purchase'], [stock, 'UOM Stock']]) {
    if (largest && unit && !sameId(unit, largest) && !sameId(unit, smallest)) {
      throw itemError(`${label} must be the largest or the smallest unit of the item.`);
    }
  }
  if (!largest && purchase && !sameId(purchase, stock)) {
    throw itemError('To purchase in another unit than the stock unit, set the largest unit, smallest unit and UOM Relation.');
  }
  return { uomPurchase: purchase, uomRelation: relation };
}

/** The item's own relation must agree with the UOM Master. Units and relation that did not change are left alone. */
async function assertRelationFits(companyId, changes, existing) {
  const [largest, smallest, relation] = ['uomLargest', 'uomSmallest', 'uomRelation'].map((field) =>
    changes[field] !== undefined ? changes[field] : existing?.[field]
  );
  if (!largest || !smallest) return;
  if (sameId(largest, existing?.uomLargest) && sameId(smallest, existing?.uomSmallest) && relation === existing?.uomRelation) return;
  const units = await UnitOfMeasurement.find({ company: companyId }).select('symbol uomType baseUom conversionFactor').lean();
  const problem = relationProblem(unitMap(units), largest, smallest, relation);
  if (problem) throw itemError(problem, 400, 'UOM_RELATION_MISMATCH');
}

export async function readStockItemForm(companyId, data, existing = null) {
  const changes = {};
  const isNew = !existing;

  if (isNew || data.name !== undefined) {
    const name = cleanName(data.name, 'Item name');
    if (!name) throw itemError('Item name is required.');
    if (name.length > 150) throw itemError('Item name cannot exceed 150 characters.');
    changes.name = name;
  }

  for (const [field, [label, max]] of Object.entries(TEXT_FIELDS)) {
    if (data[field] === undefined) continue;
    // The specification may have several lines
    const text = field === 'specification' && typeof data[field] === 'string' ? data[field].trim() : cleanName(data[field], label);
    if (text.length > max) throw itemError(`${label} cannot exceed ${max} characters.`);
    changes[field] = text;
  }

  for (const [field, label] of Object.entries(OPTION_FIELDS)) {
    if (data[field] === undefined) continue;
    const value = cleanName(data[field], label);
    if (value && value !== existing?.[field] && !STOCK_ITEM_OPTIONS[field].includes(value)) {
      throw itemError(`"${value}" is not an allowed ${label}.`, 400, 'OPTION_NOT_ALLOWED');
    }
    changes[field] = value;
  }

  for (const [field, label] of Object.entries(FLAG_FIELDS)) {
    if (data[field] === undefined) continue;
    if (typeof data[field] !== 'boolean') throw itemError(`${label} must be Yes or No.`);
    changes[field] = data[field];
  }

  for (const [field, [label, max]] of Object.entries(NUMBER_FIELDS)) {
    if (data[field] === undefined || (isNew && data[field] === null)) continue;
    const number = ['string', 'number'].includes(typeof data[field]) && String(data[field]).trim() !== '' ? Number(data[field]) : NaN;
    if (!Number.isFinite(number) || number < 0) throw itemError(`${label} must be a number and cannot be negative.`);
    if (max && number > max) throw itemError(`${label} cannot be more than ${max}.`);
    changes[field] = number;
  }

  if (data.status !== undefined) {
    if (!['active', 'inactive'].includes(data.status)) throw itemError('Status must be Active or Inactive.');
    changes.status = data.status;
  }

  if (isNew || data.category !== undefined) {
    changes.category = await readReference(ItemCategory, companyId, data.category, 'Category', existing?.category);
    if (!changes.category) throw itemError('Category is required.');
  }
  if (data.defaultWarehouse !== undefined) {
    changes.defaultWarehouse = await readReference(Warehouse, companyId, data.defaultWarehouse, 'Default Godown', existing?.defaultWarehouse);
  }
  if (data.parentItem !== undefined) {
    changes.parentItem = await readReference(StockItem, companyId, data.parentItem, 'Parent Item', existing?.parentItem);
    if (existing && changes.parentItem) await assertNoParentLoop(companyId, existing._id, changes.parentItem);
  }

  if (isNew || [...Object.keys(UOM_FIELDS), 'uomRelation'].some((field) => data[field] !== undefined)) {
    for (const [field, label] of Object.entries(UOM_FIELDS)) {
      if (data[field] === undefined) continue;
      changes[field] = await readReference(UnitOfMeasurement, companyId, data[field], label, existing?.[field]);
    }
    if ((isNew || data.uom !== undefined) && !changes.uom) throw itemError('UOM Stock is required.');
    Object.assign(changes, readUnits(data, changes, existing));
    await assertRelationFits(companyId, changes, existing);
  }

  return changes;
}

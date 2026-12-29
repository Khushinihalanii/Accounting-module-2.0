import mongoose from 'mongoose';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import Warehouse from '../models/Warehouse.js';

const TOLERANCE = 0.00001;

function stockError(message, code = 'VALIDATION_ERROR', statusCode = 400, details = undefined) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

const idOf = (ref) => (ref ? String(ref._id || ref) : '');
const roundQty = (value) => Math.round(value * 10000) / 10000;

/** Reads a quantity typed by a user; text and negative values are refused instead of becoming 0. */
export function requireQuantity(value, label = 'Quantity', { allowZero = false } = {}) {
  const text = typeof value === 'string' ? value.trim() : value;
  const qty = text === '' || text === null || text === undefined ? 0 : Number(text);
  if (!Number.isFinite(qty)) throw stockError(`${label} must be a valid number.`);
  if (qty < 0 || (qty === 0 && !allowZero)) throw stockError(`${label} must be greater than zero.`);
  if (qty > 1e9) throw stockError(`${label} is too large.`);
  return roundQty(qty);
}

/** Checks that every item and warehouse exists in this company and, unless told otherwise, is active. */
export async function assertStockMasters(companyId, { itemIds = [], warehouseIds = [] }, { requireActive = true } = {}) {
  const items = [...new Set(itemIds.map(idOf))];
  const warehouses = [...new Set(warehouseIds.map(idOf).filter(Boolean))];
  if ([...items, ...warehouses].some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    throw stockError('Select a valid stock item and warehouse on every row.');
  }
  const [itemDocs, warehouseDocs] = await Promise.all([
    StockItem.find({ _id: { $in: items }, company: companyId }).select('name code status isInventoryItem').lean(),
    Warehouse.find({ _id: { $in: warehouses }, company: companyId }).select('name code status').lean(),
  ]);
  if (itemDocs.length !== items.length) {
    throw stockError('A selected stock item was not found in this company.', 'STOCK_ITEM_NOT_FOUND', 404);
  }
  if (warehouseDocs.length !== warehouses.length) {
    throw stockError('A selected warehouse was not found in this company.', 'WAREHOUSE_NOT_FOUND', 404);
  }
  if (requireActive) {
    const inactiveItem = itemDocs.find((i) => i.status === 'inactive');
    if (inactiveItem) throw stockError(`Stock item "${inactiveItem.name}" is inactive.`, 'STOCK_ITEM_INACTIVE');
    const noStockItem = itemDocs.find((i) => i.isInventoryItem === false);
    if (noStockItem) throw stockError(`"${noStockItem.name}" is not an Inventory Item in the Item Master, so it has no stock.`, 'NOT_INVENTORY_ITEM');
    const inactiveWarehouse = warehouseDocs.find((w) => w.status === 'inactive');
    if (inactiveWarehouse) throw stockError(`Warehouse "${inactiveWarehouse.name}" is inactive.`, 'WAREHOUSE_INACTIVE');
  }
}

/**
 * Refuses a set of stock changes that would take more out of a warehouse, or out of the
 * company, than it holds. Changes to the same item are added up first.
 *
 * Opening stock belongs to the item's default warehouse. Without one its location is
 * unknown, so it can be issued from any warehouse until it is used up.
 *
 * @param {Array<{ stockItem, warehouse, quantity }>} changes - quantity is signed, in positive
 */
export async function assertStockSufficient(companyId, changes, { excludeMovements = {}, action = '' } = {}) {
  const byItem = new Map();
  for (const change of changes) {
    const itemId = idOf(change.stockItem);
    const warehouseId = idOf(change.warehouse);
    if (!byItem.has(itemId)) byItem.set(itemId, new Map());
    const perWarehouse = byItem.get(itemId);
    perWarehouse.set(warehouseId, (perWarehouse.get(warehouseId) || 0) + change.quantity);
  }

  const excluded = Object.keys(excludeMovements).length > 0
    ? await StockMovement.find({ company: companyId, status: 'posted', ...excludeMovements }).lean()
    : [];
  for (const mov of excluded) {
    const itemId = idOf(mov.stockItem);
    const warehouseId = idOf(mov.warehouse);
    if (!byItem.has(itemId)) byItem.set(itemId, new Map());
    const perWarehouse = byItem.get(itemId);
    const undo = mov.movementType === 'in' ? -mov.quantity : mov.quantity;
    perWarehouse.set(warehouseId, (perWarehouse.get(warehouseId) || 0) + undo);
  }

  for (const [itemId, perWarehouse] of byItem) {
    if (![...perWarehouse.values()].some((q) => q < -TOLERANCE)) continue;

    const item = await StockItem.findOne({ _id: itemId, company: companyId }).lean();
    // An item removed before deletion checks existed has no balance left to protect
    if (!item) continue;

    const rows = await StockMovement.aggregate([
      { $match: { company: item.company, stockItem: item._id, status: 'posted' } },
      {
        $group: {
          _id: '$warehouse',
          net: { $sum: { $cond: [{ $eq: ['$movementType', 'in'] }, '$quantity', { $multiply: ['$quantity', -1] }] } },
        },
      },
    ]);
    const balances = new Map(rows.map((r) => [String(r._id), r.net]));
    let unplacedOpening = Number(item.openingStock || 0);
    if (item.defaultWarehouse) {
      const home = String(item.defaultWarehouse);
      balances.set(home, (balances.get(home) || 0) + unplacedOpening);
      unplacedOpening = 0;
    }
    for (const [warehouseId, delta] of perWarehouse) {
      balances.set(warehouseId, (balances.get(warehouseId) || 0) + delta);
    }

    const totalDelta = [...perWarehouse.values()].reduce((sum, q) => sum + q, 0);
    const companyAfter = Number(item.currentStock || 0) + totalDelta;

    for (const [warehouseId, delta] of perWarehouse) {
      if (delta >= -TOLERANCE) continue;
      const drawnElsewhere = [...balances]
        .filter(([id]) => id !== warehouseId)
        .reduce((sum, [, net]) => sum + Math.max(0, -net), 0);
      const warehouseAfter = balances.get(warehouseId) + Math.max(0, unplacedOpening - drawnElsewhere);
      const after = totalDelta < -TOLERANCE ? Math.min(warehouseAfter, companyAfter) : warehouseAfter;
      if (after >= -TOLERANCE) continue;

      const warehouse = await Warehouse.findById(warehouseId).select('name').lean();
      const required = roundQty(-delta);
      const available = roundQty(Math.max(0, after - delta));
      const where = warehouse ? ` in "${warehouse.name}"` : '';
      throw stockError(
        action
          ? `${action} Stock of "${item.name}" (${item.code})${where} would become negative: ${required} must be taken back but only ${available} is left.`
          : `Insufficient stock of "${item.name}" (${item.code})${where}. Required: ${required}, available: ${available}.`,
        'INSUFFICIENT_STOCK',
        400,
        { item: item.name, code: item.code, warehouse: warehouse?.name || '', requested: required, available }
      );
    }
  }
}

/**
 * Saves movements and item balances together. With a `session` they belong to the caller's transaction, which takes
 * everything back when it is aborted; without one this function undoes its own work if any part fails.
 */
export async function applyStockMovements(companyId, movements, { session = null } = {}) {
  const options = session ? { session } : {};
  const applied = [];
  let saved = [];
  try {
    saved = await StockMovement.insertMany(movements, options);
    for (const mov of saved) {
      const delta = mov.movementType === 'in' ? mov.quantity : -mov.quantity;
      await StockItem.updateOne({ _id: mov.stockItem, company: companyId }, { $inc: { currentStock: delta } }, options);
      applied.push({ stockItem: mov.stockItem, delta });
    }
  } catch (err) {
    if (session) throw err;
    for (const { stockItem, delta } of applied) {
      await StockItem.updateOne({ _id: stockItem, company: companyId }, { $inc: { currentStock: -delta } });
    }
    await StockMovement.deleteMany({ _id: { $in: saved.map((m) => m._id) } });
    throw err;
  }
  return saved;
}

/** Removes movements matching the filter and takes them back out of the item balances. */
export async function removeStockMovements(filter) {
  const movements = await StockMovement.find(filter).lean();
  for (const mov of movements) {
    if (mov.status === 'posted') {
      const delta = mov.movementType === 'in' ? -mov.quantity : mov.quantity;
      await StockItem.updateOne({ _id: mov.stockItem, company: mov.company }, { $inc: { currentStock: delta } });
    }
    await StockMovement.deleteOne({ _id: mov._id });
  }
}

/**
 * Takes posted movements back out of the item balances but keeps the rows, marked cancelled, as stock history.
 * Balances and valuation read posted movements only. Undoes its own work if any part fails.
 */
export async function cancelStockMovements(filter) {
  const movements = await StockMovement.find({ ...filter, status: 'posted' }).lean();
  const cancelled = [];
  try {
    for (const mov of movements) {
      const claim = await StockMovement.updateOne({ _id: mov._id, status: 'posted' }, { $set: { status: 'cancelled' } });
      if (claim.modifiedCount !== 1) continue;
      const entry = { mov, delta: mov.movementType === 'in' ? -mov.quantity : mov.quantity, moved: false };
      cancelled.push(entry);
      await StockItem.updateOne({ _id: mov.stockItem, company: mov.company }, { $inc: { currentStock: entry.delta } });
      entry.moved = true;
    }
  } catch (err) {
    for (const { mov, delta, moved } of cancelled) {
      if (moved) {
        await StockItem.updateOne({ _id: mov.stockItem, company: mov.company }, { $inc: { currentStock: -delta } });
      }
      await StockMovement.updateOne({ _id: mov._id }, { $set: { status: 'posted' } });
    }
    throw err;
  }
  return cancelled.length;
}

/**
 * Value of the stock in hand, excluding GST:
 * Weighted Average = average cost of everything received; FIFO = cost of the latest receipts;
 * Standard Cost, or no cost recorded yet = standard purchase rate, then opening rate.
 */
export async function getStockValues(companyId, items) {
  const receipts = await StockMovement.aggregate([
    { $match: { company: new mongoose.Types.ObjectId(companyId), movementType: 'in', status: 'posted' } },
    { $lookup: { from: 'vouchertypes', localField: 'voucherType', foreignField: '_id', as: 'type' } },
    { $lookup: { from: 'inventoryvouchers', localField: 'inventoryVoucher', foreignField: '_id', as: 'stockVoucher' } },
    { $sort: { date: -1, createdAt: -1 } },
    {
      $project: {
        stockItem: 1,
        quantity: 1,
        rate: 1,
        amount: 1,
        category: { $toLower: { $ifNull: [{ $arrayElemAt: ['$type.category', 0] }, ''] } },
        stockVoucherType: { $arrayElemAt: ['$stockVoucher.voucherType', 0] },
      },
    },
  ]);

  const layersByItem = new Map();
  for (const row of receipts) {
    // Transfers and sales returns bring goods in without being a purchase cost
    if (row.stockVoucherType === 'Stock Transfer' || row.category === 'credit note') continue;
    const gross = row.quantity * row.rate;
    const value = row.amount > 0 ? Math.min(row.amount, gross) : gross;
    if (value <= 0) continue;
    const key = String(row.stockItem);
    if (!layersByItem.has(key)) layersByItem.set(key, []);
    layersByItem.get(key).push({ quantity: row.quantity, value });
  }

  const values = new Map();
  for (const item of items) {
    const onHand = Math.max(0, Number(item.currentStock || 0));
    const fallbackRate = item.standardPurchaseRate || item.openingRate || 0;
    const layers = [...(layersByItem.get(String(item._id)) || [])];
    if (item.openingStock > 0 && item.openingRate > 0) {
      layers.push({ quantity: item.openingStock, value: item.openingStock * item.openingRate });
    }

    let value = onHand * fallbackRate;
    if (layers.length > 0 && item.costingMethod !== 'Standard Cost') {
      const totalQty = layers.reduce((sum, l) => sum + l.quantity, 0);
      const averageRate = layers.reduce((sum, l) => sum + l.value, 0) / totalQty;
      if (item.costingMethod === 'Weighted Average') {
        value = onHand * averageRate;
      } else {
        let left = onHand;
        value = 0;
        for (const layer of layers) {
          const taken = Math.min(left, layer.quantity);
          value += taken * (layer.value / layer.quantity);
          left -= taken;
          if (left <= 0) break;
        }
        value += left * averageRate;
      }
    }
    values.set(String(item._id), Math.round((value + Number.EPSILON) * 100) / 100);
  }
  return values;
}

import mongoose from 'mongoose';
import InventoryVoucher from '../models/InventoryVoucher.js';
import StockBatchLot from '../models/StockBatchLot.js';
import StockItem from '../models/StockItem.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { roundMoney } from '../utils/money.js';
import { cleanName } from '../utils/textInput.js';
import { getNextInventoryVoucherNumber } from './inventoryVoucherService.js';
import { applyStockMovements, assertStockMasters, requireQuantity } from './stockBalanceService.js';

export const roundQty = (value) => Math.round(value * 10000) / 10000;
export const QTY_EPSILON = 1e-9;

function consumptionError(message, code = 'VALIDATION_ERROR', statusCode = 400, details = undefined) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

export function requireObjectId(value, label) {
  if (!value || !mongoose.Types.ObjectId.isValid(String(value))) {
    throw consumptionError(`${label} is required and must be a valid ID.`);
  }
  return new mongoose.Types.ObjectId(String(value));
}

export function optionalObjectId(value, label) {
  if (value === undefined || value === null || value === '') return null;
  if (!mongoose.Types.ObjectId.isValid(String(value))) {
    throw consumptionError(`${label} must be a valid ID.`);
  }
  return new mongoose.Types.ObjectId(String(value));
}

export function parseTransactionDate(value) {
  if (value === undefined || value === null || value === '') return new Date();
  if (typeof value === 'object' && !(value instanceof Date)) {
    throw consumptionError('Transaction date is not valid.');
  }
  const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw consumptionError('Transaction date is not valid.');
  }
  return parsed;
}

export function matchesItemUom(providedUom, itemUom) {
  if (providedUom === undefined || providedUom === null) return true;
  if (typeof providedUom === 'object') return false;
  const raw = String(providedUom).trim();
  if (!raw) return true;
  if (!itemUom) return false;

  const itemUomId = String(itemUom._id || itemUom);
  if (raw === itemUomId) return true;

  if (typeof itemUom === 'object') {
    const upper = raw.toUpperCase();
    if (itemUom.symbol && String(itemUom.symbol).trim().toUpperCase() === upper) return true;
    if (itemUom.code && String(itemUom.code).trim().toUpperCase() === upper) return true;
    if (itemUom.name && String(itemUom.name).trim().toUpperCase() === upper) return true;
  }
  return false;
}

/**
 * Computes FEFO (expiry-tracked) or FIFO lot allocations for a list of item rows
 * without mutating database state.
 */
export async function allocateLotsForItems(companyId, warehouseId, requestedRows, itemById, transactionDate) {
  const lotCacheByItem = new Map();
  const lotStateById = new Map();
  const rowAllocationsList = [];
  const allAllocations = [];

  for (const row of requestedRows) {
    const itemKey = String(row.stockItem);
    const item = itemById.get(itemKey);

    if (!lotCacheByItem.has(itemKey)) {
      const filter = {
        company: companyId,
        warehouse: warehouseId,
        stockItem: row.stockItem,
        status: 'active',
        remainingQty: { $gt: 0 },
      };
      const sort = item.expiryRequired
        ? { expiryDate: 1, receivedDate: 1 }
        : { receivedDate: 1, createdAt: 1 };

      if (item.expiryRequired) {
        filter.expiryDate = { $gte: transactionDate };
      }

      const rawLots = await StockBatchLot.find(filter).sort(sort).lean();
      const eligibleLots = rawLots
        .filter((lot) => {
          if (lot.status !== 'active' || !(Number(lot.remainingQty) > QTY_EPSILON)) return false;
          if (item.expiryRequired) {
            if (!lot.expiryDate) return false;
            if (new Date(lot.expiryDate) < transactionDate) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (item.expiryRequired) {
            const expDiff = new Date(a.expiryDate) - new Date(b.expiryDate);
            if (expDiff !== 0) return expDiff;
            return new Date(a.receivedDate) - new Date(b.receivedDate);
          }
          const recDiff = new Date(a.receivedDate) - new Date(b.receivedDate);
          if (recDiff !== 0) return recDiff;
          return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
        });

      for (const lot of eligibleLots) {
        const lotKey = String(lot._id);
        if (!lotStateById.has(lotKey)) {
          lotStateById.set(lotKey, {
            lotId: lot._id,
            lotNumber: lot.lotNumber,
            unitCost: Number(lot.unitCost || 0),
            prevRemainingQty: Number(lot.remainingQty),
            prevStatus: lot.status,
            prevUpdatedBy: lot.updatedBy || null,
            availableQty: Number(lot.remainingQty),
          });
        }
      }
      lotCacheByItem.set(itemKey, eligibleLots);
    }

    const eligibleLots = lotCacheByItem.get(itemKey);
    let remainingNeeded = row.quantity;
    const rowAllocations = [];

    for (const lot of eligibleLots) {
      if (remainingNeeded <= QTY_EPSILON) break;
      const state = lotStateById.get(String(lot._id));
      if (!state || state.availableQty <= QTY_EPSILON) continue;

      const take = roundQty(Math.min(remainingNeeded, state.availableQty));
      if (take <= 0) continue;

      state.availableQty = roundQty(state.availableQty - take);
      if (state.availableQty <= QTY_EPSILON) state.availableQty = 0;
      remainingNeeded = roundQty(remainingNeeded - take);
      if (remainingNeeded <= QTY_EPSILON) remainingNeeded = 0;

      const alloc = {
        stockItem: row.stockItem,
        lotId: lot._id,
        lotNumber: lot.lotNumber,
        quantity: take,
        unitCost: state.unitCost,
      };
      rowAllocations.push(alloc);
      allAllocations.push(alloc);
    }

    if (remainingNeeded > QTY_EPSILON) {
      const available = roundQty(row.quantity - remainingNeeded);
      throw consumptionError(
        `Insufficient eligible stock for "${item.name}" (${item.code}). Requested: ${row.quantity}, available: ${available}.`,
        'INSUFFICIENT_STOCK',
        400,
        { item: item.name, code: item.code, requested: row.quantity, available }
      );
    }

    rowAllocationsList.push({ row, item, rowAllocations });
  }

  const modifiedLots = [...lotStateById.values()].filter(
    (state) => Math.abs(state.availableQty - state.prevRemainingQty) > QTY_EPSILON
  );

  return { rowAllocationsList, allAllocations, modifiedLots };
}

/**
 * Applies precomputed lot deductions to StockBatchLot and tracks updated entries for rollback.
 */
export async function commitLotDeductions(companyId, modifiedLots, userId = null) {
  const updatedLots = [];
  for (const state of modifiedLots) {
    const nextStatus = state.availableQty <= QTY_EPSILON ? 'exhausted' : 'active';
    const res = await StockBatchLot.updateOne(
      {
        _id: state.lotId,
        company: companyId,
        status: 'active',
        remainingQty: { $gte: roundQty(state.prevRemainingQty - state.availableQty) },
      },
      {
        $set: {
          remainingQty: state.availableQty,
          status: nextStatus,
          updatedBy: userId || null,
        },
      }
    );
    if (res && res.modifiedCount === 0) {
      throw consumptionError(
        `Lot "${state.lotNumber}" changed concurrently during consumption. Please retry.`,
        'CONCURRENT_LOT_CONFLICT',
        409
      );
    }
    updatedLots.push(state);
  }
  return updatedLots;
}

/**
 * Restores StockBatchLot remaining quantities and statuses during transaction rollback.
 */
export async function restoreLotDeductions(updatedLots) {
  if (!updatedLots || updatedLots.length === 0) return;
  await Promise.all(
    updatedLots.map((state) =>
      StockBatchLot.updateOne(
        { _id: state.lotId },
        {
          $set: {
            remainingQty: state.prevRemainingQty,
            status: state.prevStatus,
            updatedBy: state.prevUpdatedBy,
          },
        }
      )
    )
  );
}

function buildResultFromExistingVoucher(voucher) {
  const allocations = [];
  for (const row of voucher.items || []) {
    for (const alloc of row.lotAllocations || []) {
      allocations.push({
        stockItem: row.stockItem,
        lotId: alloc.lotId,
        lotNumber: alloc.lotNumber,
        quantity: alloc.quantity,
        unitCost: alloc.unitCost,
      });
    }
  }
  const computedCost = allocations.reduce((sum, a) => sum + Number(a.quantity || 0) * Number(a.unitCost || 0), 0);
  const totalCost = roundMoney(allocations.length > 0 ? computedCost : Number(voucher.grandTotal || 0));

  return {
    voucherId: voucher._id,
    voucherNumber: voucher.voucherNumber,
    status: voucher.status,
    duplicate: true,
    allocations,
    totalCost,
  };
}

/**
 * Consumes stock from active StockBatchLots using FEFO (for expiry-tracked items) or FIFO,
 * posts a Stock Issue InventoryVoucher, and applies outward StockMovements via stockBalanceService.
 */
export async function consumeStockFEFO(companyId, payload = {}, userId = null) {
  const compId = requireObjectId(companyId, 'Company');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw consumptionError('Consumption payload must be an object.');
  }

  const sourceRefId = cleanName(payload.sourceRefId, 'Source reference ID');
  if (!sourceRefId) {
    throw consumptionError('sourceRefId is required for idempotent stock consumption.');
  }
  if (sourceRefId.length > 128) {
    throw consumptionError('sourceRefId cannot exceed 128 characters.');
  }

  const warehouseId = requireObjectId(payload.warehouseId, 'Warehouse');
  const branchId = optionalObjectId(payload.branchId, 'Branch');
  const sourceDocId = optionalObjectId(payload.sourceDocId, 'Source document');
  const operationalBatchId = optionalObjectId(payload.operationalBatchId, 'Operational batch');
  const costCentreId = optionalObjectId(payload.costCentreId, 'Cost centre');
  const transactionDate = parseTransactionDate(payload.transactionDate);
  const sourceModule = cleanName(payload.sourceModule, 'Source module');
  const narration = cleanName(payload.narration, 'Narration');
  if (narration.length > 1000) {
    throw consumptionError('Narration cannot exceed 1000 characters.');
  }

  const rawItems = payload.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw consumptionError('At least one item is required for stock consumption.');
  }

  const requestedRows = rawItems.map((row, index) => {
    const label = `Row ${index + 1}`;
    if (!row || typeof row !== 'object') {
      throw consumptionError(`${label}: Item row must be an object.`);
    }
    const stockItemId = requireObjectId(row.stockItem, `${label}: Stock item`);
    const quantity = requireQuantity(row.quantity, `${label}: Quantity`);
    if (row.uom !== undefined && row.uom !== null && typeof row.uom === 'object') {
      throw consumptionError(`${label}: UOM must be text or an ID.`);
    }
    return {
      stockItem: stockItemId,
      quantity,
      uom: row.uom !== undefined && row.uom !== null ? String(row.uom).trim() : '',
    };
  });

  return withCompanyBooksLock(compId, async () => {
    const existing = await InventoryVoucher.findOne({ company: compId, sourceRefId }).lean();
    if (existing) {
      return buildResultFromExistingVoucher(existing);
    }

    await assertStockMasters(compId, {
      itemIds: requestedRows.map((r) => r.stockItem),
      warehouseIds: [warehouseId],
    });

    const uniqueItemIds = [...new Set(requestedRows.map((r) => String(r.stockItem)))];
    const stockItems = await StockItem.find({ _id: { $in: uniqueItemIds }, company: compId })
      .select('name code category uom expiryRequired status isInventoryItem')
      .populate('uom', 'name symbol code decimalPlaces')
      .lean();
    const itemById = new Map(stockItems.map((item) => [String(item._id), item]));

    for (let i = 0; i < requestedRows.length; i++) {
      const row = requestedRows[i];
      const item = itemById.get(String(row.stockItem));
      if (!item) {
        throw consumptionError(`Row ${i + 1}: Stock item was not found in this company.`, 'STOCK_ITEM_NOT_FOUND', 404);
      }
      if (!matchesItemUom(row.uom, item.uom)) {
        const expected = item.uom?.symbol || item.uom?.name || 'none';
        throw consumptionError(
          `Row ${i + 1}: UOM "${row.uom}" does not match base UOM "${expected}" for "${item.name}".`,
          'INVALID_UOM',
          400
        );
      }
    }

    const { rowAllocationsList, allAllocations, modifiedLots } = await allocateLotsForItems(
      compId,
      warehouseId,
      requestedRows,
      itemById,
      transactionDate
    );

    let updatedLots = [];
    let createdVoucher = null;

    try {
      updatedLots = await commitLotDeductions(compId, modifiedLots, userId);

      const { nextNumber, numericalNumber } = await getNextInventoryVoucherNumber(
        compId,
        'Stock Issue',
        transactionDate
      );

      let totalCost = 0;
      const voucherItems = rowAllocationsList.map(({ row, item, rowAllocations }) => {
        const rowCost = roundMoney(
          rowAllocations.reduce((sum, a) => sum + a.quantity * a.unitCost, 0)
        );
        totalCost = roundMoney(totalCost + rowCost);
        const avgRate = row.quantity > 0 ? Math.round((rowCost / row.quantity) * 10000) / 10000 : 0;

        return {
          stockItem: item._id,
          itemCode: item.code || '',
          itemName: item.name,
          itemCategory: item.category || null,
          warehouse: warehouseId,
          quantity: row.quantity,
          uom: item.uom?.symbol || row.uom || 'PCS',
          rate: avgRate,
          taxableAmount: rowCost,
          gstRate: 0,
          gstAmount: 0,
          totalAmount: rowCost,
          narration,
          lotAllocations: rowAllocations.map((a) => ({
            lotId: a.lotId,
            lotNumber: a.lotNumber,
            quantity: a.quantity,
            unitCost: a.unitCost,
          })),
        };
      });

      createdVoucher = await InventoryVoucher.create({
        company: compId,
        branch: branchId,
        voucherNumber: nextNumber,
        numericalNumber,
        voucherType: 'Stock Issue',
        date: transactionDate,
        sourceWarehouse: warehouseId,
        sourceRefId,
        sourceModule,
        sourceDocId,
        operationalBatch: operationalBatchId,
        costCentre: costCentreId,
        items: voucherItems,
        subtotal: totalCost,
        taxTotal: 0,
        grandTotal: totalCost,
        status: 'posted',
        postedAt: new Date(),
        narration,
        createdBy: userId || null,
        updatedBy: userId || null,
      });

      const movements = allAllocations.map((alloc) => ({
        company: compId,
        branch: branchId,
        inventoryVoucher: createdVoucher._id,
        voucherNumber: createdVoucher.voucherNumber,
        date: transactionDate,
        stockItem: alloc.stockItem,
        warehouse: warehouseId,
        movementType: 'out',
        quantity: alloc.quantity,
        rate: alloc.unitCost,
        amount: roundMoney(alloc.quantity * alloc.unitCost),
        status: 'posted',
        narration:
          narration || `Stock Issue (${createdVoucher.voucherNumber} / Lot ${alloc.lotNumber})`,
        createdBy: userId || null,
      }));

      await applyStockMovements(compId, movements);

      return {
        voucherId: createdVoucher._id,
        voucherNumber: createdVoucher.voucherNumber,
        status: createdVoucher.status,
        duplicate: false,
        allocations: allAllocations,
        totalCost,
      };
    } catch (err) {
      if (createdVoucher?._id) {
        await InventoryVoucher.deleteOne({ _id: createdVoucher._id });
      }
      await restoreLotDeductions(updatedLots);
      throw err;
    }
  });
}

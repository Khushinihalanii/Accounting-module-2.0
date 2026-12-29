import mongoose from 'mongoose';
import InventoryVoucher from '../models/InventoryVoucher.js';
import StockBatchLot from '../models/StockBatchLot.js';
import StockItem from '../models/StockItem.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney, roundMoney } from '../utils/money.js';
import { cleanName } from '../utils/textInput.js';
import { getNextInventoryVoucherNumber } from './inventoryVoucherService.js';
import {
  applyStockMovements,
  assertStockMasters,
  removeStockMovements,
  requireQuantity,
} from './stockBalanceService.js';
import {
  allocateLotsForItems,
  commitLotDeductions,
  matchesItemUom,
  optionalObjectId,
  parseTransactionDate,
  requireObjectId,
  restoreLotDeductions,
  roundQty,
} from './stockConsumptionService.js';

function productionError(message, code = 'VALIDATION_ERROR', statusCode = 400, details = undefined) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function parseOptionalCalendarDate(value, label) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object' && !(value instanceof Date)) {
    throw productionError(`${label} is not a valid date.`);
  }
  const key = String(value instanceof Date ? value.toISOString() : value).slice(0, 10);
  const date = new Date(`${key}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== key) {
    throw productionError(`${label} is not a valid date.`);
  }
  return date;
}

function buildResultFromExistingVoucher(voucher) {
  return {
    voucherId: voucher._id,
    voucherNumber: voucher.voucherNumber,
    status: voucher.status,
    duplicate: true,
    inputAllocations: voucher.inputAllocations || [],
    outputLots: voucher.outputLots || [],
    processLossQty: Number(voucher.processLossQty || 0),
    totalInputCost: Number(voucher.totalInputCost || 0),
    totalProductionCost: Number(voucher.totalProductionCost ?? voucher.grandTotal ?? 0),
  };
}

/**
 * Records a production run: consumes input lots via FEFO/FIFO, computes total production cost
 * and yield, posts a Stock Receipt InventoryVoucher with outward input and inward output
 * StockMovements via stockBalanceService, and creates finished StockBatchLots.
 */
export async function produceStock(companyId, payload = {}, userId = null) {
  const compId = requireObjectId(companyId, 'Company');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw productionError('Production payload must be an object.');
  }

  const sourceRefId = cleanName(payload.sourceRefId, 'Source reference ID');
  if (!sourceRefId) {
    throw productionError('sourceRefId is required for idempotent production posting.');
  }
  if (sourceRefId.length > 128) {
    throw productionError('sourceRefId cannot exceed 128 characters.');
  }

  const sourceWarehouseId = requireObjectId(payload.sourceWarehouseId, 'Source warehouse');
  const targetWarehouseId = payload.targetWarehouseId
    ? requireObjectId(payload.targetWarehouseId, 'Target warehouse')
    : sourceWarehouseId;

  const branchId = optionalObjectId(payload.branchId, 'Branch');
  const sourceDocId = optionalObjectId(payload.sourceDocId, 'Source document');
  const bomId = optionalObjectId(payload.bomId, 'BOM');
  const operationalBatchId = optionalObjectId(payload.operationalBatchId, 'Operational batch');
  const costCentreId = optionalObjectId(payload.costCentreId, 'Cost centre');
  const transactionDate = parseTransactionDate(payload.transactionDate);
  const sourceModule = cleanName(payload.sourceModule, 'Source module');
  const narration = cleanName(payload.narration, 'Narration');
  if (narration.length > 1000) {
    throw productionError('Narration cannot exceed 1000 characters.');
  }

  const additionalWipCost =
    payload.additionalWipCost === undefined || payload.additionalWipCost === null || payload.additionalWipCost === ''
      ? 0
      : requireMoney(payload.additionalWipCost, 'Additional WIP cost');
  const processLossQty =
    payload.processLossQty === undefined || payload.processLossQty === null || payload.processLossQty === ''
      ? 0
      : requireQuantity(payload.processLossQty, 'Process loss quantity', { allowZero: true });

  const rawInputs = payload.inputs === undefined ? [] : payload.inputs;
  if (!Array.isArray(rawInputs)) {
    throw productionError('Production inputs must be an array.');
  }
  const rawOutputs = payload.outputs;
  if (!Array.isArray(rawOutputs) || rawOutputs.length === 0) {
    throw productionError('At least one production output is required.');
  }

  const inputRows = rawInputs.map((row, index) => {
    const label = `Input row ${index + 1}`;
    if (!row || typeof row !== 'object') {
      throw productionError(`${label}: Input row must be an object.`);
    }
    const stockItem = requireObjectId(row.stockItem, `${label}: Stock item`);
    const quantity = requireQuantity(row.quantity, `${label}: Quantity`);
    if (row.uom !== undefined && row.uom !== null && typeof row.uom === 'object') {
      throw productionError(`${label}: UOM must be text or an ID.`);
    }
    return {
      stockItem,
      quantity,
      uom: row.uom !== undefined && row.uom !== null ? String(row.uom).trim() : '',
    };
  });

  const outputRows = rawOutputs.map((row, index) => {
    const label = `Output row ${index + 1}`;
    if (!row || typeof row !== 'object') {
      throw productionError(`${label}: Output row must be an object.`);
    }
    const stockItem = requireObjectId(row.stockItem, `${label}: Stock item`);
    const quantity = requireQuantity(row.quantity, `${label}: Quantity`);
    if (row.uom !== undefined && row.uom !== null && typeof row.uom === 'object') {
      throw productionError(`${label}: UOM must be text or an ID.`);
    }
    const lotNumber = cleanName(row.lotNumber, `${label}: Lot number`);
    if (lotNumber.length > 64) {
      throw productionError(`${label}: Lot number cannot exceed 64 characters.`);
    }
    const manufactureDate = parseOptionalCalendarDate(row.manufactureDate, `${label}: Manufacture date`);
    const expiryDate = parseOptionalCalendarDate(row.expiryDate, `${label}: Expiry date`);
    if (manufactureDate && expiryDate && expiryDate < manufactureDate) {
      throw productionError(`${label}: Expiry date cannot be earlier than manufacture date.`);
    }
    return {
      stockItem,
      quantity,
      uom: row.uom !== undefined && row.uom !== null ? String(row.uom).trim() : '',
      lotNumber,
      manufactureDate,
      expiryDate,
      isByProduct: Boolean(row.isByProduct),
    };
  });

  const totalPrimaryOutputQty = roundQty(
    outputRows.filter((row) => !row.isByProduct).reduce((sum, row) => sum + row.quantity, 0)
  );
  if (totalPrimaryOutputQty <= 0) {
    throw productionError('At least one primary production output (non by-product) is required.');
  }

  return withCompanyBooksLock(compId, async () => {
    const existing = await InventoryVoucher.findOne({ company: compId, sourceRefId }).lean();
    if (existing) {
      return buildResultFromExistingVoucher(existing);
    }

    const allItemIds = [...inputRows.map((r) => r.stockItem), ...outputRows.map((r) => r.stockItem)];
    const uniqueWarehouseIds = [...new Set([String(sourceWarehouseId), String(targetWarehouseId)])];

    await assertStockMasters(compId, {
      itemIds: allItemIds,
      warehouseIds: uniqueWarehouseIds,
    });

    const uniqueItemIds = [...new Set(allItemIds.map(String))];
    const stockItems = await StockItem.find({ _id: { $in: uniqueItemIds }, company: compId })
      .select('name code category uom expiryRequired status isInventoryItem')
      .populate('uom', 'name symbol code decimalPlaces')
      .lean();
    const itemById = new Map(stockItems.map((item) => [String(item._id), item]));

    for (let i = 0; i < inputRows.length; i++) {
      const row = inputRows[i];
      const item = itemById.get(String(row.stockItem));
      if (!item) {
        throw productionError(`Input row ${i + 1}: Stock item was not found in this company.`, 'STOCK_ITEM_NOT_FOUND', 404);
      }
      if (!matchesItemUom(row.uom, item.uom)) {
        const expected = item.uom?.symbol || item.uom?.name || 'none';
        throw productionError(
          `Input row ${i + 1}: UOM "${row.uom}" does not match base UOM "${expected}" for "${item.name}".`,
          'INVALID_UOM',
          400
        );
      }
    }

    for (let i = 0; i < outputRows.length; i++) {
      const row = outputRows[i];
      const item = itemById.get(String(row.stockItem));
      if (!item) {
        throw productionError(`Output row ${i + 1}: Stock item was not found in this company.`, 'STOCK_ITEM_NOT_FOUND', 404);
      }
      if (!matchesItemUom(row.uom, item.uom)) {
        const expected = item.uom?.symbol || item.uom?.name || 'none';
        throw productionError(
          `Output row ${i + 1}: UOM "${row.uom}" does not match base UOM "${expected}" for "${item.name}".`,
          'INVALID_UOM',
          400
        );
      }
      if (item.expiryRequired && !row.expiryDate) {
        throw productionError(
          `Output row ${i + 1} (${item.name}): Expiry date is required for this item.`,
          'EXPIRY_DATE_REQUIRED',
          400
        );
      }
    }

    // Step A: Allocate input lots (no DB mutations yet)
    const { allAllocations: inputAllocations, modifiedLots } = await allocateLotsForItems(
      compId,
      sourceWarehouseId,
      inputRows,
      itemById,
      transactionDate
    );

    // Step B: Costing & Yield
    const totalInputCost = roundMoney(
      inputAllocations.reduce((sum, alloc) => sum + Number(alloc.quantity) * Number(alloc.unitCost), 0)
    );
    const totalProductionCost = roundMoney(totalInputCost + additionalWipCost);

    const totalInputQty = roundQty(inputRows.reduce((sum, r) => sum + r.quantity, 0));
    const totalOutputQty = roundQty(outputRows.reduce((sum, r) => sum + r.quantity, 0));
    const yieldBase = processLossQty > 0 ? totalOutputQty + processLossQty : totalInputQty;
    const yieldPercentage =
      yieldBase > 0 ? Math.round(((totalOutputQty / yieldBase) * 100 + Number.EPSILON) * 100) / 100 : 100;

    const primaryUnitCost =
      Math.round(((totalProductionCost / totalPrimaryOutputQty) + Number.EPSILON) * 10000) / 10000;

    const primaryIndices = outputRows
      .map((row, idx) => (!row.isByProduct ? idx : -1))
      .filter((idx) => idx >= 0);
    const lastPrimaryIdx = primaryIndices[primaryIndices.length - 1];
    let allocatedPrimaryCost = 0;

    const outputCostBreakdown = outputRows.map((row, idx) => {
      if (row.isByProduct) {
        return { unitCost: 0, lineCost: 0 };
      }
      let lineCost;
      if (idx === lastPrimaryIdx) {
        lineCost = roundMoney(totalProductionCost - allocatedPrimaryCost);
      } else {
        lineCost = roundMoney((row.quantity / totalPrimaryOutputQty) * totalProductionCost);
        allocatedPrimaryCost = roundMoney(allocatedPrimaryCost + lineCost);
      }
      const unitCost =
        primaryIndices.length === 1
          ? primaryUnitCost
          : Math.round(((lineCost / row.quantity) + Number.EPSILON) * 10000) / 10000;
      return { unitCost, lineCost };
    });

    // Step C & D: Deduct input lots, post voucher & movements, create finished lots (with full rollback)
    let updatedInputLots = [];
    let createdVoucher = null;
    let movementsApplied = false;

    try {
      updatedInputLots = await commitLotDeductions(compId, modifiedLots, userId);

      const { nextNumber, numericalNumber } = await getNextInventoryVoucherNumber(
        compId,
        'Stock Receipt',
        transactionDate
      );

      const outputRecords = outputRows.map((row, idx) => {
        const item = itemById.get(String(row.stockItem));
        const { unitCost, lineCost } = outputCostBreakdown[idx];
        const lotId = new mongoose.Types.ObjectId();
        const lotNumber = row.lotNumber || `${nextNumber}-${String(idx + 1).padStart(2, '0')}`;
        return {
          row,
          item,
          lotId,
          lotNumber,
          unitCost,
          lineCost,
        };
      });

      const outputLotSummaries = outputRecords.map((rec) => ({
        stockItem: rec.item._id,
        lotId: rec.lotId,
        lotNumber: rec.lotNumber,
        quantity: rec.row.quantity,
        unitCost: rec.unitCost,
        isByProduct: rec.row.isByProduct,
        manufactureDate: rec.row.manufactureDate,
        expiryDate: rec.row.expiryDate,
      }));

      const voucherItems = outputRecords.map((rec) => ({
        stockItem: rec.item._id,
        itemCode: rec.item.code || '',
        itemName: rec.item.name,
        itemCategory: rec.item.category || null,
        warehouse: targetWarehouseId,
        quantity: rec.row.quantity,
        uom: rec.item.uom?.symbol || rec.row.uom || 'PCS',
        rate: rec.unitCost,
        taxableAmount: rec.lineCost,
        gstRate: 0,
        gstAmount: 0,
        totalAmount: rec.lineCost,
        narration,
        lotNumber: rec.lotNumber,
        manufactureDate: rec.row.manufactureDate,
        expiryDate: rec.row.expiryDate,
        isByProduct: rec.row.isByProduct,
        lotAllocations: [
          {
            lotId: rec.lotId,
            lotNumber: rec.lotNumber,
            quantity: rec.row.quantity,
            unitCost: rec.unitCost,
          },
        ],
      }));

      createdVoucher = await InventoryVoucher.create({
        company: compId,
        branch: branchId,
        voucherNumber: nextNumber,
        numericalNumber,
        voucherType: 'Stock Receipt',
        date: transactionDate,
        sourceWarehouse: sourceWarehouseId,
        destinationWarehouse: targetWarehouseId,
        sourceRefId,
        sourceModule,
        sourceDocId,
        operationalBatch: operationalBatchId,
        costCentre: costCentreId,
        bomId,
        additionalWipCost,
        processLossQty,
        yieldPercentage,
        totalInputCost,
        totalProductionCost,
        inputAllocations,
        outputLots: outputLotSummaries,
        items: voucherItems,
        subtotal: totalProductionCost,
        taxTotal: 0,
        grandTotal: totalProductionCost,
        status: 'posted',
        postedAt: new Date(),
        narration,
        createdBy: userId || null,
        updatedBy: userId || null,
      });

      const inputMovements = inputAllocations.map((alloc) => ({
        company: compId,
        branch: branchId,
        inventoryVoucher: createdVoucher._id,
        voucherNumber: createdVoucher.voucherNumber,
        date: transactionDate,
        stockItem: alloc.stockItem,
        warehouse: sourceWarehouseId,
        movementType: 'out',
        quantity: alloc.quantity,
        rate: alloc.unitCost,
        amount: roundMoney(alloc.quantity * alloc.unitCost),
        status: 'posted',
        narration: narration || `Production Input (${createdVoucher.voucherNumber} / Lot ${alloc.lotNumber})`,
        createdBy: userId || null,
      }));

      const outputMovements = outputRecords.map((rec) => ({
        company: compId,
        branch: branchId,
        inventoryVoucher: createdVoucher._id,
        voucherNumber: createdVoucher.voucherNumber,
        date: transactionDate,
        stockItem: rec.item._id,
        warehouse: targetWarehouseId,
        movementType: 'in',
        quantity: rec.row.quantity,
        rate: rec.unitCost,
        amount: rec.lineCost,
        status: 'posted',
        narration: narration || `Production Output (${createdVoucher.voucherNumber} / Lot ${rec.lotNumber})`,
        createdBy: userId || null,
      }));

      await applyStockMovements(compId, [...inputMovements, ...outputMovements]);
      movementsApplied = true;

      const outputLotDocs = outputRecords.map((rec, idx) => ({
        _id: rec.lotId,
        company: compId,
        branch: branchId,
        warehouse: targetWarehouseId,
        stockItem: rec.item._id,
        lotNumber: rec.lotNumber,
        receivedDate: transactionDate,
        manufactureDate: rec.row.manufactureDate,
        expiryDate: rec.row.expiryDate,
        initialQty: rec.row.quantity,
        remainingQty: rec.row.quantity,
        unitCost: rec.unitCost,
        sourceType: 'PRODUCTION',
        sourceDocId: createdVoucher._id,
        sourceRefId: `${sourceRefId}:OUT:${idx + 1}`,
        status: 'active',
        createdBy: userId || null,
        updatedBy: userId || null,
      }));

      const insertedOutputLots = await StockBatchLot.insertMany(outputLotDocs);
      const finalOutputLots = outputLotSummaries.map((summary, idx) => ({
        ...summary,
        lotId: insertedOutputLots?.[idx]?._id || summary.lotId,
      }));

      return {
        voucherId: createdVoucher._id,
        voucherNumber: createdVoucher.voucherNumber,
        status: createdVoucher.status,
        duplicate: false,
        inputAllocations,
        outputLots: finalOutputLots,
        processLossQty,
        totalInputCost,
        totalProductionCost,
      };
    } catch (err) {
      if (movementsApplied && createdVoucher?._id) {
        await removeStockMovements({ company: compId, inventoryVoucher: createdVoucher._id });
      }
      if (createdVoucher?._id) {
        await StockBatchLot.deleteMany({
          company: compId,
          sourceType: 'PRODUCTION',
          sourceDocId: createdVoucher._id,
        });
        await InventoryVoucher.deleteOne({ _id: createdVoucher._id });
      }
      await restoreLotDeductions(updatedInputLots);
      throw err;
    }
  });
}

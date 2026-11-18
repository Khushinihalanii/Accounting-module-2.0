import mongoose from 'mongoose';
import {
  getInventoryMasters as serviceGetInventoryMasters,
  generateAccountingEntriesFromInventory as serviceGenerateEntries,
  calculateInventoryRow,
} from '../services/inventoryService.js';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import { successResponse } from '../utils/response.js';

export async function getInventoryMasters(req, res, next) {
  try {
    const { companyId } = req.params;
    const { branchId } = req.query;
    const masters = await serviceGetInventoryMasters(companyId, branchId);
    return successResponse(res, masters);
  } catch (err) {
    next(err);
  }
}

export async function calculateAccountingEntries(req, res, next) {
  try {
    const { companyId } = req.params;
    const { voucherTypeCategory, partyLedgerId, inventoryItems, isInterstate } = req.body;
    const result = await serviceGenerateEntries({
      companyId,
      voucherTypeCategory,
      partyLedgerId,
      inventoryItems: inventoryItems || [],
      isInterstate: Boolean(isInterstate),
    });
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getStockSummaryReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const compId = new mongoose.Types.ObjectId(companyId);

    const items = await StockItem.find({ company: compId, status: 'active' })
      .populate('category', 'name code')
      .populate('uom', 'name symbol')
      .populate('defaultWarehouse', 'name code')
      .sort({ name: 1 })
      .lean();

    const summary = items.map((item) => ({
      itemId: item._id,
      name: item.name,
      code: item.code,
      category: item.category?.name || 'General',
      uom: item.uom?.symbol || 'PCS',
      hsnCode: item.hsnCode || '',
      gstRate: item.gstRate || 0,
      standardPurchaseRate: item.standardPurchaseRate || 0,
      standardSellingRate: item.standardSellingRate || 0,
      openingStock: item.openingStock || 0,
      currentStock: item.currentStock || 0,
      stockValue: Math.round((item.currentStock * (item.standardPurchaseRate || item.openingRate || 0)) * 100) / 100,
    }));

    return successResponse(res, { items: summary });
  } catch (err) {
    next(err);
  }
}

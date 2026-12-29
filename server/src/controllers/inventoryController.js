import mongoose from 'mongoose';
import {
  getInventoryMasters as serviceGetInventoryMasters,
  generateAccountingEntriesFromInventory as serviceGenerateEntries,
  calculateInventoryRow,
  getNextWarehouseCode,
  getWarehouseFpoOptions as serviceGetWarehouseFpoOptions,
  createWarehouse as serviceCreateWarehouse,
  updateWarehouse as serviceUpdateWarehouse,
  deleteWarehouse as serviceDeleteWarehouse,
  getNextStockItemCode,
  listStockItems as serviceListStockItems,
  getStockItem as serviceGetStockItem,
  createStockItem as serviceCreateStockItem,
  updateStockItem as serviceUpdateStockItem,
  deleteStockItem as serviceDeleteStockItem,
  getNextUomCode,
  listUoms as serviceListUoms,
  getUom as serviceGetUom,
  createUom as serviceCreateUom,
  updateUom as serviceUpdateUom,
  deleteUom as serviceDeleteUom,
  getNextItemCategoryCode,
  listItemCategories as serviceListItemCategories,
  getItemCategory as serviceGetItemCategory,
  createItemCategory as serviceCreateItemCategory,
  updateItemCategory as serviceUpdateItemCategory,
  deleteItemCategory as serviceDeleteItemCategory,
} from '../services/inventoryService.js';
import { getStockValues } from '../services/stockBalanceService.js';
import { STOCK_ITEM_OPTIONS } from '../config/stockItemOptions.js';
import { CONVERTIBLE_UOM_TYPES, UOM_TYPES } from '../config/uomTypes.js';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import Warehouse from '../models/Warehouse.js';
import { getCompanyAuthorizedBranchObjectIds, getUserBranchAuthContext } from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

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

    const stockValues = await getStockValues(companyId, items);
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
      stockValue: stockValues.get(String(item._id)) || 0,
    }));

    return successResponse(res, { items: summary });
  } catch (err) {
    next(err);
  }
}

// --- Warehouse / Godown CRUD ---
export async function getWarehouseNextCode(req, res, next) {
  try {
    const { companyId } = req.params;
    const branchId = req.query.branchId || req.query.branch || null;
    const nextCode = await getNextWarehouseCode(companyId, branchId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function getWarehouseFpoOptions(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await serviceGetWarehouseFpoOptions(companyId, {
      branchId: req.query.branchId || req.query.branch || null,
      fpoId: req.query.fpoId || null,
      actorReq: req,
    });
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function listWarehouses(req, res, next) {
  try {
    const { companyId } = req.params;
    const branchCtx = getUserBranchAuthContext(req);
    const filter = { company: companyId };
    if (req.isLegacyBranch) {
      filter.branch = null;
    } else if (req.query.branchId && req.query.branchId !== 'all') {
      filter.branch = req.branchId || req.query.branchId;
    } else if (!branchCtx.canAccessAllBranches) {
      const allowedIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
      filter.branch = branchCtx.canViewLegacyUnassigned ? { $in: [...allowedIds, null] } : { $in: allowedIds };
    }
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    const warehouses = await Warehouse.find(filter)
      .populate('branch', 'name code district state country pinCode officeAddress address fpoId fpoCode fpoName')
      .populate('fpoId', 'fpoCode fpoName status')
      .sort({ createdAt: -1 })
      .lean();
    return successResponse(res, { warehouses });
  } catch (err) {
    next(err);
  }
}

export async function createWarehouse(req, res, next) {
  try {
    const warehouse = await serviceCreateWarehouse(req.params.companyId, req.body, req.user?._id, req);
    return successResponse(res, { warehouse }, 'Warehouse created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateWarehouse(req, res, next) {
  try {
    const warehouse = await serviceUpdateWarehouse(req.params.companyId, req.params.id, req.body, req.user?._id, req);
    return successResponse(res, { warehouse }, 'Warehouse updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function deleteWarehouse(req, res, next) {
  try {
    const result = await serviceDeleteWarehouse(req.params.companyId, req.params.id, req);
    return successResponse(res, result, result.message);
  } catch (err) {
    next(err);
  }
}

// --- Stock Item CRUD ---
export async function getStockItemNextCode(req, res, next) {
  try {
    const nextCode = await getNextStockItemCode(req.params.companyId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function listStockItems(req, res, next) {
  try {
    return successResponse(res, await serviceListStockItems(req.params.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export function getStockItemOptions(req, res) {
  return successResponse(res, STOCK_ITEM_OPTIONS);
}

export async function getStockItem(req, res, next) {
  try {
    return successResponse(res, await serviceGetStockItem(req.params.companyId, req.params.id));
  } catch (err) {
    next(err);
  }
}

export async function createStockItem(req, res, next) {
  try {
    const item = await serviceCreateStockItem(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, { item }, 'Stock item created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateStockItem(req, res, next) {
  try {
    const item = await serviceUpdateStockItem(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, { item }, 'Stock item updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function deleteStockItem(req, res, next) {
  try {
    const result = await serviceDeleteStockItem(req.params.companyId, req.params.id);
    return successResponse(res, result, result.message);
  } catch (err) {
    next(err);
  }
}

// --- UOM CRUD ---
export async function getUomNextCode(req, res, next) {
  try {
    const nextCode = await getNextUomCode(req.params.companyId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function listUoms(req, res, next) {
  try {
    return successResponse(res, await serviceListUoms(req.params.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export function getUomOptions(req, res) {
  return successResponse(res, { uomTypes: UOM_TYPES, convertibleTypes: CONVERTIBLE_UOM_TYPES });
}

export async function getUom(req, res, next) {
  try {
    return successResponse(res, { uom: await serviceGetUom(req.params.companyId, req.params.id) });
  } catch (err) {
    next(err);
  }
}

export async function createUom(req, res, next) {
  try {
    const uom = await serviceCreateUom(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, { uom }, 'UOM created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateUom(req, res, next) {
  try {
    const uom = await serviceUpdateUom(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, { uom }, 'UOM updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function deleteUom(req, res, next) {
  try {
    const result = await serviceDeleteUom(req.params.companyId, req.params.id);
    return successResponse(res, result, result.message);
  } catch (err) {
    next(err);
  }
}

// --- Item Category CRUD ---
export async function getItemCategoryNextCode(req, res, next) {
  try {
    const nextCode = await getNextItemCategoryCode(req.params.companyId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function listItemCategories(req, res, next) {
  try {
    return successResponse(res, await serviceListItemCategories(req.params.companyId, req.query));
  } catch (err) {
    next(err);
  }
}

export async function getItemCategory(req, res, next) {
  try {
    return successResponse(res, { category: await serviceGetItemCategory(req.params.companyId, req.params.id) });
  } catch (err) {
    next(err);
  }
}

export async function createItemCategory(req, res, next) {
  try {
    const category = await serviceCreateItemCategory(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, { category }, 'Item category created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateItemCategory(req, res, next) {
  try {
    const category = await serviceUpdateItemCategory(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, { category }, 'Item category updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function deleteItemCategory(req, res, next) {
  try {
    const result = await serviceDeleteItemCategory(req.params.companyId, req.params.id);
    return successResponse(res, result, result.message);
  } catch (err) {
    next(err);
  }
}

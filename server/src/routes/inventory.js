import { Router } from 'express';
import {
  getInventoryMasters,
  calculateAccountingEntries,
  getStockSummaryReport,
  getWarehouseNextCode,
  getWarehouseFpoOptions,
  listWarehouses,
  createWarehouse,
  updateWarehouse,
  deleteWarehouse,
  getStockItemNextCode,
  listStockItems,
  getStockItemOptions,
  getStockItem,
  createStockItem,
  updateStockItem,
  deleteStockItem,
  getUomNextCode,
  listUoms,
  getUomOptions,
  getUom,
  createUom,
  updateUom,
  deleteUom,
  getItemCategoryNextCode,
  listItemCategories,
  getItemCategory,
  createItemCategory,
  updateItemCategory,
  deleteItemCategory,
} from '../controllers/inventoryController.js';
import { authenticate, requireCompanyAccess, requireBranchAccess, requirePermission } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/masters', requirePermission('inventory_management.read', 'ledgers.read', 'vouchers.read', 'companies.read'), getInventoryMasters);
router.post('/calculate-entries', requirePermission('vouchers.create', 'vouchers.read'), calculateAccountingEntries);
router.get('/stock-summary', requirePermission('inventory_management.read', 'reports.read', 'ledgers.read'), getStockSummaryReport);

// Warehouses (Unit-wise: UNITPREFIX-WH-001)
router.get('/warehouses/next-code', requireBranchAccess({ required: false, allowConsolidated: true }), requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getWarehouseNextCode);
router.get('/warehouses/fpo-options', requireBranchAccess({ required: false, allowConsolidated: true }), requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getWarehouseFpoOptions);
router.get('/warehouses', requireBranchAccess({ required: false, allowConsolidated: true }), requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), listWarehouses);
router.post('/warehouses', requirePermission('inventory_management.create', 'ledgers.create', 'companies.create'), createWarehouse);
router.put('/warehouses/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateWarehouse);
router.patch('/warehouses/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateWarehouse);
router.delete('/warehouses/:id', requirePermission('inventory_management.delete', 'ledgers.delete', 'companies.update'), deleteWarehouse);

// Stock Items (Common Org-level: ITM-001)
router.get('/stock-items/next-code', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getStockItemNextCode);
router.get('/stock-items', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), listStockItems);
router.get('/stock-items/options', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getStockItemOptions);
router.get('/stock-items/:id', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getStockItem);
router.post('/stock-items', requirePermission('inventory_management.create', 'ledgers.create', 'companies.create'), createStockItem);
router.put('/stock-items/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateStockItem);
router.patch('/stock-items/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateStockItem);
router.delete('/stock-items/:id', requirePermission('inventory_management.delete', 'ledgers.delete', 'companies.update'), deleteStockItem);

// Units of Measurement (Common Org-level: UOM-001)
router.get('/uoms/next-code', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getUomNextCode);
router.get('/uoms', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), listUoms);
router.get('/uoms/options', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getUomOptions);
router.get('/uoms/:id', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getUom);
router.post('/uoms', requirePermission('inventory_management.create', 'ledgers.create', 'companies.create'), createUom);
router.put('/uoms/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateUom);
router.patch('/uoms/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateUom);
router.delete('/uoms/:id', requirePermission('inventory_management.delete', 'ledgers.delete', 'companies.update'), deleteUom);

// Item Categories (Common Org-level: ICAT-001)
router.get('/categories/next-code', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getItemCategoryNextCode);
router.get('/categories', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), listItemCategories);
router.get('/categories/:id', requirePermission('inventory_management.read', 'ledgers.read', 'companies.read'), getItemCategory);
router.post('/categories', requirePermission('inventory_management.create', 'ledgers.create', 'companies.create'), createItemCategory);
router.put('/categories/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateItemCategory);
router.patch('/categories/:id', requirePermission('inventory_management.update', 'ledgers.update', 'companies.update'), updateItemCategory);
router.delete('/categories/:id', requirePermission('inventory_management.delete', 'ledgers.delete', 'companies.update'), deleteItemCategory);

export default router;

import { Router } from 'express';
import {
  getInventoryMasters,
  calculateAccountingEntries,
  getStockSummaryReport,
  getWarehouseNextCode,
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
  createUom,
  updateUom,
  deleteUom,
  getItemCategoryNextCode,
  listItemCategories,
  createItemCategory,
  updateItemCategory,
  deleteItemCategory,
} from '../controllers/inventoryController.js';
import { authenticate, requireCompanyAccess, requireBranchAccess, requirePermission } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/masters', requirePermission('ledgers.read', 'vouchers.read', 'companies.read'), getInventoryMasters);
router.post('/calculate-entries', requirePermission('vouchers.create', 'vouchers.read'), calculateAccountingEntries);
router.get('/stock-summary', requirePermission('reports.read', 'ledgers.read'), getStockSummaryReport);

// Warehouses (Unit-wise: UNITPREFIX-WH-001)
router.get('/warehouses/next-code', requireBranchAccess({ required: false, allowConsolidated: true }), requirePermission('ledgers.read', 'companies.read'), getWarehouseNextCode);
router.get('/warehouses', requireBranchAccess({ required: false, allowConsolidated: true }), requirePermission('ledgers.read', 'companies.read'), listWarehouses);
router.post('/warehouses', requirePermission('ledgers.create', 'companies.create'), createWarehouse);
router.put('/warehouses/:id', requirePermission('ledgers.update', 'companies.update'), updateWarehouse);
router.patch('/warehouses/:id', requirePermission('ledgers.update', 'companies.update'), updateWarehouse);
router.delete('/warehouses/:id', requirePermission('ledgers.delete', 'companies.update'), deleteWarehouse);

// Stock Items (Common Org-level: ITM-001)
router.get('/stock-items/next-code', requirePermission('ledgers.read', 'companies.read'), getStockItemNextCode);
router.get('/stock-items', requirePermission('ledgers.read', 'companies.read'), listStockItems);
router.get('/stock-items/options', requirePermission('ledgers.read', 'companies.read'), getStockItemOptions);
router.get('/stock-items/:id', requirePermission('ledgers.read', 'companies.read'), getStockItem);
router.post('/stock-items', requirePermission('ledgers.create', 'companies.create'), createStockItem);
router.put('/stock-items/:id', requirePermission('ledgers.update', 'companies.update'), updateStockItem);
router.patch('/stock-items/:id', requirePermission('ledgers.update', 'companies.update'), updateStockItem);
router.delete('/stock-items/:id', requirePermission('ledgers.delete', 'companies.update'), deleteStockItem);

// Units of Measurement (Common Org-level: UOM-001)
router.get('/uoms/next-code', requirePermission('ledgers.read', 'companies.read'), getUomNextCode);
router.get('/uoms', requirePermission('ledgers.read', 'companies.read'), listUoms);
router.post('/uoms', requirePermission('ledgers.create', 'companies.create'), createUom);
router.put('/uoms/:id', requirePermission('ledgers.update', 'companies.update'), updateUom);
router.patch('/uoms/:id', requirePermission('ledgers.update', 'companies.update'), updateUom);
router.delete('/uoms/:id', requirePermission('ledgers.delete', 'companies.update'), deleteUom);

// Item Categories (Common Org-level: ICAT-001)
router.get('/categories/next-code', requirePermission('ledgers.read', 'companies.read'), getItemCategoryNextCode);
router.get('/categories', requirePermission('ledgers.read', 'companies.read'), listItemCategories);
router.post('/categories', requirePermission('ledgers.create', 'companies.create'), createItemCategory);
router.put('/categories/:id', requirePermission('ledgers.update', 'companies.update'), updateItemCategory);
router.patch('/categories/:id', requirePermission('ledgers.update', 'companies.update'), updateItemCategory);
router.delete('/categories/:id', requirePermission('ledgers.delete', 'companies.update'), deleteItemCategory);

export default router;

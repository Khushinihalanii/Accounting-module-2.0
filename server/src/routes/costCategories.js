import { Router } from 'express';
import {
  listCostCategories,
  getCostCategoryStats,
  getCostCategory,
  createCostCategory,
  updateCostCategory,
  updateCostCategoryStatus,
  deleteCostCategory,
} from '../controllers/costCategoryController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/stats',
  requirePermission('cost_categories.read', 'companies.read', 'ledgers.read'),
  getCostCategoryStats
);

router.get(
  '/',
  requirePermission('cost_categories.read', 'companies.read', 'ledgers.read'),
  listCostCategories
);

router.get(
  '/:id',
  requirePermission('cost_categories.read', 'companies.read', 'ledgers.read'),
  getCostCategory
);

router.post(
  '/',
  requirePermission('cost_categories.create', 'ledgers.create'),
  createCostCategory
);

router.patch(
  '/:id/status',
  requirePermission('cost_categories.update', 'ledgers.update'),
  updateCostCategoryStatus
);

router.patch(
  '/:id',
  requirePermission('cost_categories.update', 'ledgers.update'),
  updateCostCategory
);

router.put(
  '/:id',
  requirePermission('cost_categories.update', 'ledgers.update'),
  updateCostCategory
);

router.delete(
  '/:id',
  requirePermission('cost_categories.delete', 'ledgers.delete'),
  deleteCostCategory
);

export default router;


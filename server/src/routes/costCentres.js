import { Router } from 'express';
import {
  listCostCentres,
  getCostAllocationsReport,
  getNextCostCentreCode,
  getBidirectionalCostReport,
  getCostCentre,
  createCostCentre,
  updateCostCentre,
  updateCostCentreStatus,
  deleteCostCentre,
} from '../controllers/costCentreController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/allocations',
  requirePermission('cost_centres.read', 'cost_categories.read', 'ledgers.read', 'companies.read'),
  getCostAllocationsReport
);

router.get(
  '/next-code',
  requirePermission('cost_centres.read', 'companies.read', 'ledgers.read'),
  getNextCostCentreCode
);

router.get(
  '/bidirectional-report',
  requirePermission('cost_centres.read', 'cost_categories.read', 'ledgers.read', 'companies.read'),
  getBidirectionalCostReport
);

router.get(
  '/',
  requirePermission('cost_centres.read', 'companies.read', 'ledgers.read'),
  listCostCentres
);

router.get(
  '/:id',
  requirePermission('cost_centres.read', 'companies.read', 'ledgers.read'),
  getCostCentre
);

router.post(
  '/',
  requirePermission('cost_centres.create', 'ledgers.create'),
  createCostCentre
);

router.patch(
  '/:id/status',
  requirePermission('cost_centres.update', 'ledgers.update'),
  updateCostCentreStatus
);

router.patch(
  '/:id',
  requirePermission('cost_centres.update', 'ledgers.update'),
  updateCostCentre
);

router.put(
  '/:id',
  requirePermission('cost_centres.update', 'ledgers.update'),
  updateCostCentre
);

router.delete(
  '/:id',
  requirePermission('cost_centres.delete', 'ledgers.delete'),
  deleteCostCentre
);

export default router;


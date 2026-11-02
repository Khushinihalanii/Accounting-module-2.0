import { Router } from 'express';
import {
  getDashboardStats,
  getNextCode,
  listCharges,
  getChargeById,
  createCharge,
  updateCharge,
  deleteCharge,
} from '../controllers/serviceChargeOtherController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Stats & Next Code
router.get(
  '/dashboard-stats',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  getDashboardStats
);

router.get(
  '/next-code',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  getNextCode
);

// Listing & Details
router.get(
  '/',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  listCharges
);

router.get(
  '/:id',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  getChargeById
);

// CRUD
router.post(
  '/',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  createCharge
);

router.put(
  '/:id',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  updateCharge
);

router.delete(
  '/:id',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  deleteCharge
);

export default router;


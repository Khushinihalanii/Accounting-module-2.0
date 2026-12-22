import { Router } from 'express';
import {
  list,
  getById,
  create,
  update,
  approve,
  cancel,
  calculateTaxes,
  getNextNumber,
} from '../controllers/serviceOrderRecordController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use(requireCompanyAccess('companyId'));
router.use(requireBranchAccess({ required: false, allowConsolidated: true }));

// Tax calculation helper endpoint
router.post(
  '/calculate-taxes',
  requirePermission('vouchers.read', 'vouchers.create'),
  calculateTaxes
);

// Get next sequential SOR number
router.get(
  '/next-number',
  requirePermission('vouchers.read', 'vouchers.create'),
  getNextNumber
);

// List SORs
router.get(
  '/',
  requirePermission('vouchers.read'),
  list
);

// Get SOR by ID
router.get(
  '/:id',
  requirePermission('vouchers.read'),
  getById
);

// Create SOR
router.post(
  '/',
  requirePermission('vouchers.create'),
  create
);

// Update draft SOR
router.put(
  '/:id',
  requirePermission('vouchers.update'),
  update
);

// Approve SOR
router.post(
  '/:id/approve',
  requirePermission('vouchers.approve'),
  approve
);

// Cancel SOR
router.post(
  '/:id/cancel',
  requirePermission('vouchers.cancel', 'vouchers.reverse'),
  cancel
);

export default router;

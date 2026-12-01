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
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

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
  requirePermission('vouchers.update'),
  approve
);

// Cancel SOR
router.post(
  '/:id/cancel',
  requirePermission('vouchers.update', 'vouchers.delete'),
  cancel
);

export default router;

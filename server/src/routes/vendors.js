import { Router } from 'express';
import {
  createVendor,
  listVendors,
  getVendorById,
  updateVendor,
  toggleVendorStatus,
  deleteVendor,
  getNextCode,
} from '../controllers/vendorController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

// Allow access when companyId is present in params, headers, or body
router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

router.get(
  '/next-code',
  requirePermission('ledgers.read', 'companies.read'),
  getNextCode
);

router.get(
  '/',
  requirePermission('ledgers.read', 'companies.read'),
  listVendors
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createVendor
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getVendorById
);

router.put(
  '/:id',
  requirePermission('ledgers.update'),
  updateVendor
);

router.patch(
  '/:id',
  requirePermission('ledgers.update'),
  updateVendor
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update'),
  toggleVendorStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteVendor
);

export default router;

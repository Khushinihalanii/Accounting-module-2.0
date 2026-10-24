import { Router } from 'express';
import {
  listVoucherTypes,
  getVoucherType,
  createVoucherType,
  updateVoucherType,
  deleteVoucherType,
  getVoucherTypeStats,
  initializePredefinedVoucherTypes,
} from '../controllers/voucherTypeController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/stats',
  requirePermission('voucher_types.read', 'companies.read'),
  getVoucherTypeStats
);

router.get(
  '/',
  requirePermission('voucher_types.read', 'companies.read'),
  listVoucherTypes
);

router.get(
  '/:id',
  requirePermission('voucher_types.read', 'companies.read'),
  getVoucherType
);

router.post(
  '/',
  requirePermission('voucher_types.create'),
  createVoucherType
);

router.post(
  '/initialize',
  requirePermission('voucher_types.create'),
  initializePredefinedVoucherTypes
);

router.patch(
  '/:id',
  requirePermission('voucher_types.update'),
  updateVoucherType
);

router.delete(
  '/:id',
  requirePermission('voucher_types.delete'),
  deleteVoucherType
);

export default router;

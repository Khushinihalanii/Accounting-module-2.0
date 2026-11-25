import { Router } from 'express';
import {
  getNextVoucherNumber,
  getPartyBills,
  listVouchers,
  getVoucher,
  createVoucher,
  updateVoucher,
  postVoucher,
  cancelVoucher,
  deleteDraftVoucher,
  deleteVoucher,
} from '../controllers/voucherController.js';
import { getDayBookReport } from '../controllers/reportController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess, requireSuperAdmin } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/next-number',
  requirePermission('vouchers.read'),
  getNextVoucherNumber
);

router.get(
  '/day-book',
  requirePermission('reports.read', 'vouchers.read'),
  getDayBookReport
);

router.get(
  '/party-bills/:partyId',
  requirePermission('vouchers.read', 'vouchers.create'),
  getPartyBills
);

router.get(
  '/',
  requirePermission('vouchers.read'),
  listVouchers
);

router.get(
  '/:id',
  requirePermission('vouchers.read'),
  getVoucher
);

router.post(
  '/',
  requirePermission('vouchers.create'),
  createVoucher
);

router.patch(
  '/:id',
  requireSuperAdmin,
  updateVoucher
);

router.put(
  '/:id',
  requireSuperAdmin,
  updateVoucher
);

router.post(
  '/:id/post',
  requirePermission('vouchers.create', 'vouchers.update'),
  postVoucher
);

router.post(
  '/:id/cancel',
  requirePermission('vouchers.delete', 'vouchers.update'),
  cancelVoucher
);

router.delete(
  '/:id',
  requirePermission('vouchers.delete'),
  deleteVoucher
);

export default router;

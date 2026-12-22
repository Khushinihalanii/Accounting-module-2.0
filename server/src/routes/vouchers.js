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
  correctPostedVoucher,
  deleteDraftVoucher,
  deleteVoucher,
} from '../controllers/voucherController.js';
import { getDayBookReport } from '../controllers/reportController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';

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
  (req, res, next) =>
    String(req.body?.status || '').trim().toLowerCase() === 'posted'
      ? requirePermission('vouchers.post')(req, res, next)
      : next(),
  createVoucher
);

router.patch(
  '/:id',
  requirePermission('vouchers.update'),
  updateVoucher
);

router.put(
  '/:id',
  requirePermission('vouchers.update'),
  updateVoucher
);

router.post(
  '/:id/post',
  requirePermission('vouchers.post'),
  postVoucher
);

router.post(
  '/:id/cancel',
  requirePermission('vouchers.cancel'),
  cancelVoucher
);

router.post(
  '/:id/correct',
  requirePermission('vouchers.update'),
  requirePermission('vouchers.cancel', 'vouchers.reverse'),
  requirePermission('vouchers.create', 'vouchers.post'),
  correctPostedVoucher
);

router.delete(
  '/:id',
  requirePermission('vouchers.delete'),
  deleteVoucher
);

export default router;

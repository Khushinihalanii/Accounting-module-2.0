import { Router } from 'express';
import {
  getNextNumber,
  previewTds,
  list,
  getById,
  create,
  update,
  postBill,
  cancel,
  remove,
} from '../controllers/vendorBillController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use(requireCompanyAccess('companyId'));

router.get(
  '/next-number',
  requirePermission('vouchers.read', 'transactions.read'),
  getNextNumber
);

router.post(
  '/preview-tds',
  requirePermission('vouchers.read', 'vouchers.create', 'transactions.create'),
  previewTds
);

router.get(
  '/',
  requirePermission('vouchers.read', 'transactions.read', 'ledgers.read'),
  requireBranchAccess({ required: false, allowConsolidated: true }),
  list
);

router.get(
  '/:id',
  requirePermission('vouchers.read', 'transactions.read', 'ledgers.read'),
  getById
);

router.post(
  '/',
  requirePermission('vouchers.create', 'transactions.create'),
  (req, res, next) => {
    const targetStatus = String(req.body?.status || 'posted').trim().toLowerCase();
    return targetStatus === 'posted' ? requirePermission('vouchers.post')(req, res, next) : next();
  },
  requireBranchAccess({ required: false, allowConsolidated: true }),
  create
);

router.put(
  '/:id',
  requirePermission('vouchers.update', 'vouchers.create', 'transactions.create'),
  (req, res, next) => {
    const targetStatus = String(req.body?.status || '').trim().toLowerCase();
    return targetStatus === 'posted' ? requirePermission('vouchers.post')(req, res, next) : next();
  },
  requireBranchAccess({ required: false, allowConsolidated: true }),
  update
);

router.post(
  '/:id/post',
  requirePermission('vouchers.post'),
  postBill
);

router.post(
  '/:id/cancel',
  requirePermission('vouchers.cancel', 'vouchers.reverse'),
  cancel
);

router.delete(
  '/:id',
  requirePermission('vouchers.delete'),
  remove
);

export default router;

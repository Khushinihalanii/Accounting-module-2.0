import { Router } from 'express';
import {
  getNextNumber,
  list,
  getById,
  create,
  update,
  postInvoice,
  cancel,
  remove,
  downloadPdf,
} from '../controllers/receivableInvoiceController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use(requireCompanyAccess('companyId'));

router.get(
  '/next-number',
  requirePermission('vouchers.read', 'transactions.read'),
  getNextNumber
);

router.get(
  '/',
  requirePermission('vouchers.read', 'transactions.read', 'ledgers.read'),
  requireBranchAccess({ required: false, allowConsolidated: true }),
  list
);

router.get(
  '/:id/pdf',
  requirePermission('vouchers.read', 'transactions.read', 'ledgers.read'),
  downloadPdf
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
    const isDraft = String(req.body?.status ?? '').trim().toLowerCase() === 'draft';
    return isDraft ? next() : requirePermission('vouchers.post')(req, res, next);
  },
  requireBranchAccess({ required: false, allowConsolidated: true }),
  create
);

router.put(
  '/:id',
  requirePermission('vouchers.update', 'vouchers.create', 'transactions.create'),
  (req, res, next) => {
    const staysDraft = !req.body?.status || String(req.body.status).trim().toLowerCase() === 'draft';
    return staysDraft ? next() : requirePermission('vouchers.post')(req, res, next);
  },
  requireBranchAccess({ required: false, allowConsolidated: true }),
  update
);

router.post(
  '/:id/post',
  requirePermission('vouchers.post'),
  postInvoice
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

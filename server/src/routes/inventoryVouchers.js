import { Router } from 'express';
import {
  listVouchers,
  getVoucher,
  createVoucher,
  postVoucher,
  cancelVoucher,
  getNextNumber,
} from '../controllers/inventoryVoucherController.js';
import { consumeStock } from '../controllers/stockConsumptionController.js';
import { produce } from '../controllers/stockProductionController.js';
import { authenticate, requireCompanyAccess, requireBranchAccess, requirePermission } from '../middleware/auth.js';
import goodsReceiptRoutes from './goodsReceipts.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));
router.use(requireBranchAccess({ required: false, allowConsolidated: true }));

// Goods Receipt Notes are inventory vouchers with their own approval workflow and purchasing.* permissions
router.use('/goods-receipts', goodsReceiptRoutes);

router.get('/next-number', requirePermission('vouchers.read'), getNextNumber);
router.get('/', requirePermission('vouchers.read'), listVouchers);
router.post('/consume', requirePermission('vouchers.create'), requirePermission('vouchers.post'), consumeStock);
router.post('/produce', requirePermission('vouchers.create'), requirePermission('vouchers.post'), produce);
router.post(
  '/',
  requirePermission('vouchers.create'),
  (req, res, next) =>
    req.body?.status === 'draft' ? next() : requirePermission('vouchers.post')(req, res, next),
  createVoucher
);
router.get('/:id', requirePermission('vouchers.read'), getVoucher);
router.post('/:id/post', requirePermission('vouchers.post'), postVoucher);
router.post('/:id/cancel', requirePermission('vouchers.cancel'), cancelVoucher);

export default router;

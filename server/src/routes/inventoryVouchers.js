import { Router } from 'express';
import {
  listVouchers,
  getVoucher,
  createVoucher,
  postVoucher,
  cancelVoucher,
  getNextNumber,
} from '../controllers/inventoryVoucherController.js';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-number', getNextNumber);
router.get('/', listVouchers);
router.post('/', createVoucher);
router.get('/:id', getVoucher);
router.post('/:id/post', postVoucher);
router.post('/:id/cancel', cancelVoucher);

export default router;

import { Router } from 'express';
import {
  approve,
  cancel,
  create,
  get,
  list,
  nextNumber,
  reject,
  submit,
  update,
} from '../controllers/goodsReceiptController.js';
import { requirePermission } from '../middleware/auth.js';

// Mounted inside routes/inventoryVouchers.js, which already checks sign-in, company and branch access
const router = Router({ mergeParams: true });

router.get('/', requirePermission('purchasing.read'), list);
router.get('/next-number', requirePermission('purchasing.create'), nextNumber);
router.post('/', requirePermission('purchasing.create'), create);
router.get('/:id', requirePermission('purchasing.read'), get);
router.put('/:id', requirePermission('purchasing.update'), update);
router.post('/:id/submit', requirePermission('purchasing.create', 'purchasing.update'), submit);
router.post('/:id/approve', requirePermission('purchasing.approve'), approve);
router.post('/:id/reject', requirePermission('purchasing.approve'), reject);
router.post('/:id/cancel', requirePermission('purchasing.delete'), cancel);

export default router;

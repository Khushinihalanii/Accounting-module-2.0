import { Router } from 'express';
import {
  getRegister,
  getCandidates,
  manualLink,
  unlink,
} from '../controllers/voucherLinkController.js';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/register', requirePermission('vouchers.read'), getRegister);
router.get('/candidates', requirePermission('vouchers.read'), getCandidates);
router.post('/link', requirePermission('vouchers.create', 'vouchers.update'), manualLink);
router.post('/manual-link', requirePermission('vouchers.create', 'vouchers.update'), manualLink);
router.post('/unlink/:id', requirePermission('vouchers.update', 'vouchers.delete'), unlink);
router.post('/:id/unlink', requirePermission('vouchers.update', 'vouchers.delete'), unlink);

export default router;

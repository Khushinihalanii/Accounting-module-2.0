import { Router } from 'express';
import {
  getRegister,
  getCandidates,
  manualLink,
  unlink,
} from '../controllers/voucherLinkController.js';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/register', getRegister);
router.get('/candidates', getCandidates);
router.post('/link', manualLink);
router.post('/manual-link', manualLink);
router.post('/unlink/:id', unlink);
router.post('/:id/unlink', unlink);

export default router;

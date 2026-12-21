import { Router } from 'express';
import { createTransaction, listTransactions } from '../controllers/transactionController.js';
import {
  authenticate,
  requirePermission,
  requireOperationalUser,
  requireCompanyAccess,
} from '../middleware/auth.js';

const router = Router();

router.use(authenticate);
router.use(requireOperationalUser);
router.use(requireCompanyAccess('companyId'));

router.post('/', requirePermission('transactions.create'), createTransaction);
router.get('/', requirePermission('transactions.read'), listTransactions);

export default router;

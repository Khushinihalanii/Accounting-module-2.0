import { Router } from 'express';
import { createTransaction, listTransactions } from '../controllers/transactionController.js';
import { authenticate, requirePermission, requireOperationalUser } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);
router.use(requireOperationalUser);

router.post('/', requirePermission('transactions.create'), createTransaction);
router.get('/', requirePermission('transactions.read'), listTransactions);

export default router;

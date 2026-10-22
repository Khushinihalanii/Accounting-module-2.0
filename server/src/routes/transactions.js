import { Router } from 'express';
import { createTransaction, listTransactions } from '../controllers/transactionController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.post('/', requirePermission('transactions.create'), createTransaction);
router.get('/', requirePermission('transactions.read'), listTransactions);

export default router;

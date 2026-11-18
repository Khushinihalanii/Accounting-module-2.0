import { Router } from 'express';
import {
  getInventoryMasters,
  calculateAccountingEntries,
  getStockSummaryReport,
} from '../controllers/inventoryController.js';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/masters', getInventoryMasters);
router.post('/calculate-entries', calculateAccountingEntries);
router.get('/stock-summary', getStockSummaryReport);

export default router;

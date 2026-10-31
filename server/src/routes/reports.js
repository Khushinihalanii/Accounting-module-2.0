import { Router } from 'express';
import {
  getDayBookReport,
  getLedgerReport,
  getTrialBalanceReport,
} from '../controllers/reportController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Trial Balance report route - accessible by users with reports.read OR ledgers.read
router.get(
  '/trial-balance',
  requirePermission('reports.read', 'ledgers.read'),
  getTrialBalanceReport
);

// Day Book report route - accessible by users with reports.read OR vouchers.read
router.get(
  '/day-book',
  requirePermission('reports.read', 'vouchers.read'),
  getDayBookReport
);

// Ledger Report route - accessible by users with reports.read OR ledgers.read
router.get(
  '/ledger/:ledgerId',
  requirePermission('reports.read', 'ledgers.read'),
  getLedgerReport
);

router.get(
  '/ledger',
  requirePermission('reports.read', 'ledgers.read'),
  getLedgerReport
);

export default router;

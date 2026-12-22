import { Router } from 'express';
import {
  getDayBookReport,
  getLedgerReport,
  getTrialBalanceReport,
  getProfitLossReport,
  getBalanceSheetReport,
  getBudgetVsActualReport,
  getDashboardSummaryReport,
  getCashFlowReport,
  getGstReport,
  getAgeingReport,
} from '../controllers/reportController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Enforce explicit -reports.read negative override before allowing ledger/voucher report fallbacks
router.use((req, res, next) => {
  if (!req.isSuperAdmin && req.revokedPermissions instanceof Set && req.revokedPermissions.has('reports.read')) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Forbidden. Financial report access has been explicitly revoked.',
      },
    });
  }
  next();
});

// Dashboard summary route - accessible by users with reports.read, ledgers.read, or companies.read
router.get(
  '/dashboard-summary',
  requirePermission('reports.read', 'ledgers.read', 'companies.read'),
  getDashboardSummaryReport
);

// Budget vs Actual report route
router.get(
  '/budget-vs-actual',
  requirePermission('reports.read', 'budgets.read'),
  getBudgetVsActualReport
);

// Balance Sheet report route - accessible by users with reports.read OR ledgers.read
router.get(
  '/balance-sheet',
  requirePermission('reports.read', 'ledgers.read'),
  getBalanceSheetReport
);

// Profit & Loss report route - accessible by users with reports.read OR ledgers.read
router.get(
  '/profit-loss',
  requirePermission('reports.read', 'ledgers.read'),
  getProfitLossReport
);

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

// Cash Flow Statement report route - accessible by users with reports.read OR ledgers.read OR vouchers.read
router.get(
  '/cash-flow',
  requirePermission('reports.read', 'ledgers.read', 'vouchers.read'),
  getCashFlowReport
);

// GST Summary report route - accessible by users with reports.read OR ledgers.read OR vouchers.read
router.get(
  '/gst-summary',
  requirePermission('reports.read', 'ledgers.read', 'vouchers.read'),
  getGstReport
);

router.get(
  '/gst',
  requirePermission('reports.read', 'ledgers.read', 'vouchers.read'),
  getGstReport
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

// Consolidated & Detailed Ageing Report (Payable & Receivable)
router.get(
  '/ageing',
  requirePermission('reports.read', 'ledgers.read', 'vouchers.read'),
  getAgeingReport
);

export default router;

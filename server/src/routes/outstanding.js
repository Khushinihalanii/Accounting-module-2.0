import express from 'express';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';
import * as controller from '../controllers/outstandingController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Consolidated Outstanding Reports
router.get(
  '/',
  requirePermission('credit_limits.read', 'reports.read', 'ledgers.read'),
  controller.getOutstandingReport
);

router.get(
  '/receivables',
  requirePermission('credit_limits.read', 'reports.read', 'ledgers.read'),
  (req, res, next) => {
    req.query.type = 'receivable';
    return controller.getOutstandingReport(req, res, next);
  }
);

router.get(
  '/payables',
  requirePermission('credit_limits.read', 'reports.read', 'ledgers.read'),
  (req, res, next) => {
    req.query.type = 'payable';
    return controller.getOutstandingReport(req, res, next);
  }
);

// Ageing Analysis Matrix
router.get(
  '/ageing',
  requirePermission('credit_limits.read', 'reports.read', 'ledgers.read'),
  controller.getAgeingAnalysis
);

// Credit Limit Utilization Report
router.get(
  '/credit-limits',
  requirePermission('credit_limits.read', 'reports.read', 'ledgers.read'),
  controller.getCreditLimitUtilization
);

// Party-specific outstanding and check limit
router.get(
  '/parties/:partyId',
  requirePermission('credit_limits.read', 'reports.read', 'ledgers.read'),
  controller.getPartyOutstanding
);

router.get(
  '/parties/:partyId/check-limit',
  requirePermission('credit_limits.read', 'vouchers.create', 'ledgers.read'),
  controller.checkPartyCreditLimit
);

// Credit Limit Override Audit Trail
router.post(
  '/overrides',
  requirePermission('credit_limits.override', 'credit_limits.manage', 'vouchers.create'),
  controller.recordCreditLimitOverride
);

router.get(
  '/overrides',
  requirePermission('credit_limits.read', 'reports.read'),
  controller.getCreditLimitOverrides
);

export default router;

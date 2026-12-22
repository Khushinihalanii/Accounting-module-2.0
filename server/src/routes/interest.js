import { Router } from 'express';
import {
  listRules,
  getRule,
  createRule,
  updateRule,
  deleteRule,
  calculateInterest,
  postVoucher,
  listPostingsHistory,
} from '../controllers/interestController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));
router.use(requireBranchAccess({ required: false, allowConsolidated: true }));

// 1. Calculate Interest on Overdue Bills & Generate Report
router.get(
  '/calculate',
  requirePermission('interest_calculation.read', 'interest_calculation.calculate', 'reports.read'),
  calculateInterest
);

// 2. Post Accounting Voucher for Reviewed Interest Items
router.post(
  '/post-voucher',
  requirePermission('interest_calculation.post'),
  postVoucher
);

// 3. View Interest Postings History
router.get(
  '/history',
  requirePermission('interest_calculation.read', 'reports.read'),
  listPostingsHistory
);

// 4. Interest Rules CRUD
router.get(
  '/rules',
  requirePermission('interest_calculation.read', 'interest_calculation.configure', 'ledgers.read'),
  listRules
);

router.post(
  '/rules',
  requirePermission('interest_calculation.configure', 'interest_calculation.create', 'interest_calculation.manage'),
  createRule
);

router.get(
  '/rules/:id',
  requirePermission('interest_calculation.read', 'interest_calculation.configure'),
  getRule
);

router.patch(
  '/rules/:id',
  requirePermission('interest_calculation.configure', 'interest_calculation.update', 'interest_calculation.manage'),
  updateRule
);

router.delete(
  '/rules/:id',
  requirePermission('interest_calculation.configure', 'interest_calculation.delete', 'interest_calculation.manage'),
  deleteRule
);

export default router;


import { Router } from 'express';
import {
  getNextCode,
  listBudgets,
  getBudget,
  createBudget,
  updateBudget,
  toggleBudgetStatus,
  deleteBudget,
  getBudgetVsActualReport,
  checkVoucherBudget,
} from '../controllers/budgetController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Report route: Budget vs Actual
router.get(
  '/report/budget-vs-actual',
  requirePermission('budgets.read', 'reports.read'),
  getBudgetVsActualReport
);

// Pre-check budget impact for voucher entries
router.post(
  '/check-voucher',
  requirePermission('vouchers.create', 'vouchers.update', 'budgets.read'),
  checkVoucherBudget
);

// Budget Master CRUD
router.get(
  '/next-code',
  requirePermission('budgets.read', 'accounting_groups.read'),
  getNextCode
);

router.get(
  '/',
  requirePermission('budgets.read', 'accounting_groups.read'),
  listBudgets
);

router.post(
  '/',
  requirePermission('budgets.create', 'budgets.manage'),
  createBudget
);

router.get(
  '/:id',
  requirePermission('budgets.read', 'accounting_groups.read'),
  getBudget
);

router.patch(
  '/:id',
  requirePermission('budgets.update', 'budgets.manage'),
  updateBudget
);

router.patch(
  '/:id/toggle-status',
  requirePermission('budgets.update', 'budgets.manage'),
  toggleBudgetStatus
);

router.delete(
  '/:id',
  requirePermission('budgets.delete', 'budgets.manage'),
  deleteBudget
);

export default router;


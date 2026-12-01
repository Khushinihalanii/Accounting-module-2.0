import { Router } from 'express';
import {
  getDashboardStats,
  getNextDocNumber,
  listRules,
  getRuleById,
  createRule,
  updateRule,
  deleteRule,
  simulateCalculation,
  calculateAdvancePaymentTds,
  calculateFinalBillTds,
  getPartyAdvancesWithTds,
} from '../controllers/tdsConfigurationController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Dashboard stats & Document generation
router.get(
  '/dashboard-stats',
  requirePermission('ledgers.read', 'accounting_groups.read', 'companies.read'),
  getDashboardStats
);

router.get(
  '/next-document-number',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  getNextDocNumber
);

// TDS Simulation & Calculation Engine endpoint
router.post(
  '/simulate-calculation',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  simulateCalculation
);

// TDS on Advance Payment (Gross-up & Normal modes)
router.post(
  '/calculate-advance-tds',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read', 'vouchers.read'),
  calculateAdvancePaymentTds
);

// TDS Final Bill Adjustment (prevents double deduction on advances)
router.post(
  '/calculate-final-bill-tds',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read', 'vouchers.read'),
  calculateFinalBillTds
);

// Party unadjusted advances with prior TDS info
router.get(
  '/parties/:partyId/advances',
  requirePermission('companies.read', 'ledgers.read', 'vouchers.read'),
  getPartyAdvancesWithTds
);

// Listing & Details
router.get(
  '/',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  listRules
);

router.get(
  '/:id',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read'),
  getRuleById
);

// Create, Update, Delete
router.post(
  '/',
  requirePermission('ledgers.read', 'accounting_groups.read', 'companies.read'),
  createRule
);

router.put(
  '/:id',
  requirePermission('ledgers.read', 'accounting_groups.read', 'companies.read'),
  updateRule
);

router.delete(
  '/:id',
  requirePermission('ledgers.read', 'accounting_groups.read', 'companies.read'),
  deleteRule
);

export default router;


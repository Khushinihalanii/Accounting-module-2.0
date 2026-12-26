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
  getAdvanceTdsSections,
  calculateAdvancePaymentTds,
  createAdvancePayment,
  postAdvancePayment,
  listAdvancePayments,
  getAdvancePaymentById,
  calculateFinalBillTds,
  getPartyAdvancesWithTds,
  linkPartyAdvanceToBills,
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

// Financial-year-aware TDS sections & rules for Advance Payments
router.get(
  '/advance-sections',
  requirePermission('companies.read', 'ledgers.read', 'tds_configuration.read', 'vouchers.read'),
  getAdvanceTdsSections
);

// TDS on Advance Payment (Gross-up & Normal modes + PAN/Threshold validation)
router.post(
  '/calculate-advance-tds',
  requirePermission('companies.read', 'ledgers.read', 'tds_configuration.read', 'vouchers.read'),
  calculateAdvancePaymentTds
);

// Advance Payment Workflow (Create Draft / Post Payment / History / Details)
router.get(
  '/advance-payments',
  requirePermission('vouchers.read', 'ledgers.read'),
  listAdvancePayments
);

router.get(
  '/advance-payments/:voucherId',
  requirePermission('vouchers.read', 'ledgers.read'),
  getAdvancePaymentById
);

router.post(
  '/advance-payments',
  requirePermission('vouchers.create'),
  (req, res, next) =>
    !req.body?.status || String(req.body.status).trim().toLowerCase() === 'draft'
      ? next()
      : requirePermission('vouchers.post')(req, res, next),
  createAdvancePayment
);

router.post(
  '/advance-payments/:voucherId/post',
  requirePermission('vouchers.post'),
  postAdvancePayment
);

// TDS Final Bill Adjustment (prevents double deduction on advances)
router.post(
  '/calculate-final-bill-tds',
  requirePermission('companies.read', 'ledgers.read', 'accounting_groups.read', 'vouchers.read'),
  calculateFinalBillTds
);

// Party unadjusted advances with prior TDS info & linking to purchase invoices
router.get(
  '/parties/:partyId/advances',
  requirePermission('companies.read', 'ledgers.read', 'vouchers.read'),
  getPartyAdvancesWithTds
);

router.post(
  '/parties/:partyId/link-advance',
  requirePermission('bill_allocations.allocate', 'vouchers.create', 'vouchers.update'),
  linkPartyAdvanceToBills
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
  requirePermission('tds_configuration.create'),
  createRule
);

router.put(
  '/:id',
  requirePermission('tds_configuration.update'),
  updateRule
);

router.delete(
  '/:id',
  requirePermission('tds_configuration.delete'),
  deleteRule
);

export default router;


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


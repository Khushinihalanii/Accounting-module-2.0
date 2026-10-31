import { Router } from 'express';
import {
  listLedgers,
  getLedger,
  createLedger,
  createMultipleLedgers,
  updateLedger,
  deleteLedger,
  getLedgerStats,
  getChartOfAccounts,
  previewImport,
  executeImport,
  getNextCode,
} from '../controllers/ledgerController.js';
import { getLedgerReport } from '../controllers/reportController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/chart-of-accounts',
  requirePermission('accounting_groups.read', 'ledgers.read'),
  getChartOfAccounts
);

router.post(
  '/import-preview',
  requirePermission('ledgers.create'),
  previewImport
);

router.post(
  '/import',
  requirePermission('ledgers.create'),
  executeImport
);

router.get(
  '/next-code',
  requirePermission('ledgers.read', 'companies.read'),
  getNextCode
);

router.get(
  '/stats',
  requirePermission('ledgers.read', 'companies.read'),
  getLedgerStats
);

router.get(
  '/',
  requirePermission('ledgers.read', 'companies.read'),
  listLedgers
);

router.get(
  '/:id/report',
  requirePermission('ledgers.read', 'reports.read'),
  (req, res, next) => {
    req.params.ledgerId = req.params.id;
    return getLedgerReport(req, res, next);
  }
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getLedger
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createLedger
);

router.post(
  '/bulk',
  requirePermission('ledgers.create'),
  createMultipleLedgers
);

router.patch(
  '/:id',
  requirePermission('ledgers.update'),
  updateLedger
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteLedger
);

export default router;

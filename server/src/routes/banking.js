import express from 'express';
import { authenticate, requireCompanyAccess, requireBranchAccess, requirePermission } from '../middleware/auth.js';
import * as controller from '../controllers/bankingController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));
router.use(requireBranchAccess({ required: false, allowConsolidated: true }));

// 1. Bank Accounts Master
router.get(
  '/accounts',
  requirePermission('banking.read', 'ledgers.read', 'reports.read'),
  controller.getBankAccounts
);

router.post(
  '/accounts',
  requirePermission('banking.manage', 'ledgers.create'),
  controller.createBankAccount
);

router.put(
  '/accounts/:ledgerId',
  requirePermission('banking.manage', 'ledgers.update'),
  controller.updateBankAccount
);

// 2. Bank Reconciliation (BRS)
router.get(
  '/reconciliation',
  requirePermission('banking.read', 'vouchers.read', 'reports.read'),
  controller.getBankReconciliation
);

router.post(
  '/reconciliation/reconcile',
  requirePermission('banking.reconcile', 'banking.manage'),
  controller.reconcileTransactions
);

router.post(
  '/reconciliation/unmatch',
  requirePermission('banking.unmatch', 'banking.manage'),
  controller.unmatchTransaction
);

router.post(
  '/reconciliation/auto-match',
  requirePermission('banking.reconcile', 'banking.manage'),
  controller.autoMatchBankStatement
);

// 3. Bank Statement Import & Matching
router.post(
  '/statements/parse-preview',
  requirePermission('banking.import_statement', 'banking.manage'),
  controller.parseStatementPreview
);

router.post(
  '/statements/validate',
  requirePermission('banking.import_statement', 'banking.manage'),
  controller.validateStatementRows
);

router.post(
  '/statements/import',
  requirePermission('banking.import_statement', 'banking.manage'),
  controller.importBankStatement
);

router.get(
  '/statements',
  requirePermission('banking.read', 'banking.import_statement', 'reports.read'),
  controller.getBankStatements
);

router.get(
  '/statements/entries',
  requirePermission('banking.read', 'banking.import_statement', 'reports.read'),
  controller.getBankStatementEntries
);

router.get(
  '/statements/entries/:entryId/candidate-vouchers',
  requirePermission('banking.read', 'banking.reconcile', 'vouchers.read'),
  controller.getCandidateVouchers
);

router.post(
  '/statements/manual-match',
  requirePermission('banking.reconcile', 'banking.manage'),
  controller.manualMatchStatementEntry
);

router.post(
  '/statements/entries/:entryId/unmatch',
  requirePermission('banking.unmatch', 'banking.manage'),
  controller.unmatchStatementEntry
);

router.delete(
  '/statements/:statementId',
  requirePermission('banking.manage', 'banking.import_statement'),
  controller.deleteBankStatement
);

// 4. Reports & Books
router.get(
  '/reports/brs',
  requirePermission('banking.read', 'reports.read'),
  controller.getBrsReport
);

router.get(
  '/reports/bank-book',
  requirePermission('banking.read', 'reports.read', 'vouchers.read', 'ledgers.read'),
  controller.getBankBook
);

router.get(
  '/reports/cash-book',
  requirePermission('banking.read', 'reports.read', 'vouchers.read', 'ledgers.read'),
  controller.getCashBook
);

// 5. Audit Trail
router.get(
  '/audit-trail',
  requirePermission('banking.read', 'reports.read'),
  controller.getBankingAuditTrail
);

export default router;


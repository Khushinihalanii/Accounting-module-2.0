import { Router } from 'express';
import {
  listAccountingGroups,
  getAccountingGroup,
  getNextGroupCode,
  createAccountingGroup,
  createMultipleAccountingGroups,
  updateAccountingGroup,
  deleteAccountingGroup,
  handleCopySingleGroup,
  handlePreviewCopyMultipleGroups,
  handleCopyMultipleGroups,
} from '../controllers/accountingGroupController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/',
  requirePermission('accounting_groups.read', 'companies.read'),
  listAccountingGroups
);

router.get(
  '/next-code',
  requirePermission('accounting_groups.read', 'companies.read'),
  getNextGroupCode
);

router.get(
  '/:id',
  requirePermission('accounting_groups.read', 'companies.read'),
  getAccountingGroup
);

router.post(
  '/',
  requirePermission('accounting_groups.create'),
  createAccountingGroup
);

router.post(
  '/bulk',
  requirePermission('accounting_groups.create'),
  createMultipleAccountingGroups
);

router.post(
  '/copy-single',
  requirePermission('accounting_groups.create'),
  handleCopySingleGroup
);

router.post(
  '/copy-preview',
  requirePermission('accounting_groups.create'),
  handlePreviewCopyMultipleGroups
);

router.post(
  '/copy-multiple',
  requirePermission('accounting_groups.create'),
  handleCopyMultipleGroups
);

router.patch(
  '/:id',
  requirePermission('accounting_groups.update'),
  updateAccountingGroup
);

router.delete(
  '/:id',
  requirePermission('accounting_groups.delete'),
  deleteAccountingGroup
);

export default router;

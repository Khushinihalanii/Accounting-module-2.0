import { Router } from 'express';
import {
  listAccountingGroups,
  getAccountingGroup,
  createAccountingGroup,
  createMultipleAccountingGroups,
  updateAccountingGroup,
  deleteAccountingGroup,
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

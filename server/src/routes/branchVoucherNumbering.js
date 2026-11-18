import { Router } from 'express';
import {
  listBranchNumbering,
  upsertBranchNumbering,
} from '../controllers/branchVoucherNumberingController.js';
import {
  authenticate,
  requirePermission,
  requireCompanyAccess,
  requireBranchAccess,
} from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get(
  '/:branchId',
  requireBranchAccess({ required: true }),
  requirePermission('branches.manage', 'voucher_types.read', 'vouchers.read', 'companies.read'),
  listBranchNumbering
);

router.put(
  '/:branchId/:voucherTypeId',
  requireBranchAccess({ required: true }),
  requirePermission('branches.manage', 'voucher_types.manage', 'companies.manage'),
  upsertBranchNumbering
);

router.post(
  '/:branchId/:voucherTypeId',
  requireBranchAccess({ required: true }),
  requirePermission('branches.manage', 'voucher_types.manage', 'companies.manage'),
  upsertBranchNumbering
);

export default router;

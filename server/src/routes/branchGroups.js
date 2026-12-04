import { Router } from 'express';
import {
  getBranchGroup,
  updateBranchGroup,
  deleteBranchGroup,
  assignBranches,
  removeBranch,
} from '../controllers/branchGroupController.js';
import { authenticate, requirePermission, requireOperationalUser } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);
router.use(requireOperationalUser);

// Branch Group details & modifications
router.get(
  '/:id',
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  getBranchGroup
);
router.patch('/:id', requirePermission('branches.manage'), updateBranchGroup);
router.put('/:id', requirePermission('branches.manage'), updateBranchGroup);
router.delete('/:id', requirePermission('branches.manage'), deleteBranchGroup);

// Branch assignment within a group
router.post('/:id/branches', requirePermission('branches.manage'), assignBranches);
router.delete('/:id/branches/:branchId', requirePermission('branches.manage'), removeBranch);

export default router;

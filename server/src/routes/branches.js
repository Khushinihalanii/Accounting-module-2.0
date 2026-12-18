import { Router } from 'express';
import {
  getBranch,
  updateBranch,
  updateBranchStatus,
  deleteBranch,
} from '../controllers/branchController.js';
import { authenticate, requirePermission, requireOperationalUser } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);
router.use(requireOperationalUser);

router.get('/:id', requirePermission('branches.manage', 'companies.read'), getBranch);
router.patch('/:id', requirePermission('branches.manage'), updateBranch);
router.patch('/:id/status', requirePermission('branches.manage'), updateBranchStatus);
router.delete('/:id', requirePermission('branches.manage'), deleteBranch);

export default router;

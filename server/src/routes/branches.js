import { Router } from 'express';
import {
  getBranch,
  updateBranch,
  updateBranchStatus,
} from '../controllers/branchController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.get('/:id', requirePermission('branches.manage', 'companies.read'), getBranch);
router.patch('/:id', requirePermission('branches.manage'), updateBranch);
router.patch('/:id/status', requirePermission('branches.manage'), updateBranchStatus);

export default router;

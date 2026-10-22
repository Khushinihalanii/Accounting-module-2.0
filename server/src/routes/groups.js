import { Router } from 'express';
import {
  listGroups,
  createGroup,
  getGroup,
  updateGroup,
  addMemberCompany,
  removeMemberCompany,
} from '../controllers/groupController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('groups.manage', 'companies.read'), listGroups);
router.post('/', requirePermission('groups.manage'), createGroup);
router.get('/:id', requirePermission('groups.manage', 'companies.read'), getGroup);
router.patch('/:id', requirePermission('groups.manage'), updateGroup);
router.post('/:id/members', requirePermission('groups.manage'), addMemberCompany);
router.delete('/:id/members/:companyId', requirePermission('groups.manage'), removeMemberCompany);

export default router;

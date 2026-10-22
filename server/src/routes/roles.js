import { Router } from 'express';
import { listRoles, createRole, updateRole } from '../controllers/roleController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('roles.read'), listRoles);
router.post('/', requirePermission('roles.create'), createRole);
router.patch('/:id', requirePermission('roles.update'), updateRole);

export default router;

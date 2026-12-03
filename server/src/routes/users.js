import { Router } from 'express';
import {
  listUsers,
  createUser,
  getUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
} from '../controllers/userController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('users.read'), listUsers);
router.post('/', requirePermission('users.create'), createUser);
router.get('/:id', requirePermission('users.read'), getUser);
router.patch('/:id', requirePermission('users.update'), updateUser);
router.patch('/:id/status', requirePermission('users.disable'), updateUserStatus);
router.patch('/:id/reset-password', requirePermission('users.update'), resetUserPassword);

export default router;

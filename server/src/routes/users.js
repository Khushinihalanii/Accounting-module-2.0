import { Router } from 'express';
import rateLimit from 'express-rate-limit';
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

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many password reset attempts. Please try again later.',
    },
  },
});

router.use(authenticate);

router.get('/', requirePermission('users.read'), listUsers);
router.post('/', requirePermission('users.create'), createUser);
router.get('/:id', requirePermission('users.read'), getUser);
router.patch('/:id', requirePermission('users.update'), updateUser);
router.patch('/:id/status', requirePermission('users.disable'), updateUserStatus);
router.patch('/:id/reset-password', passwordResetLimiter, requirePermission('users.update'), resetUserPassword);

export default router;

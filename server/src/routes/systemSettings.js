import { Router } from 'express';
import {
  getPublicSystemSettings,
  getUserSystemContext,
  getSystemSettingsAdmin,
  patchSystemSettingsAdmin,
  patchCompanyModuleConfig,
} from '../controllers/systemSettingsController.js';
import { authenticate, requireSuperAdmin } from '../middleware/auth.js';

const router = Router();

// Public safe bootstrap (branding + theme + layout before login)
router.get('/bootstrap', getPublicSystemSettings);

// Authenticated user context (effective module access + branding + theme + safe limits)
router.get('/context', authenticate, getUserSystemContext);

// Super Admin-exclusive global & company configuration endpoints
router.get('/', authenticate, requireSuperAdmin, getSystemSettingsAdmin);
router.patch('/', authenticate, requireSuperAdmin, patchSystemSettingsAdmin);
router.patch('/companies/:companyId', authenticate, requireSuperAdmin, patchCompanyModuleConfig);

export default router;

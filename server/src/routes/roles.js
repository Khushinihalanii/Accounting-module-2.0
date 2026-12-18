import { Router } from 'express';
import {
  listRoles,
  getRole,
  getPermissionsRegistry,
  getRoleTemplates,
  createRole,
  updateRole,
  duplicateRole,
  updateRoleStatus,
  deleteRole,
  getRoleUsers,
  assignUsersToRole,
  getRoleHistory,
  listAuditLogs,
} from '../controllers/roleController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

// Dynamic module & permission registry
router.get(
  '/permissions-registry',
  requirePermission('roles.read', 'users.read', 'users.create', 'users.update'),
  getPermissionsRegistry
);

// RBAC Audit Trail (must precede /:id route)
router.get('/audit-logs', requirePermission('roles.read', 'users.read'), listAuditLogs);

// Role catalog & statistics
router.get('/templates', requirePermission('roles.read', 'roles.create'), getRoleTemplates);
router.get('/', requirePermission('roles.read'), listRoles);
router.post('/', requirePermission('roles.create'), createRole);

// Single role management
router.get('/:id', requirePermission('roles.read'), getRole);
router.get('/:id/history', requirePermission('roles.read'), getRoleHistory);
router.patch('/:id', requirePermission('roles.update'), updateRole);
router.delete('/:id', requirePermission('roles.delete', 'roles.update'), deleteRole);

// Role duplication & status toggle
router.post('/:id/duplicate', requirePermission('roles.create'), duplicateRole);
router.patch('/:id/status', requirePermission('roles.update'), updateRoleStatus);

// Role user assignments
router.get('/:id/users', requirePermission('roles.read'), getRoleUsers);
router.post('/:id/assign-users', requirePermission('roles.update'), assignUsersToRole);

export default router;

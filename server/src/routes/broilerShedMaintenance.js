import { Router } from 'express';
import { requirePermission } from '../middleware/auth.js';
import * as ctrl from '../controllers/broilerShedMaintenanceController.js';

const router = Router({ mergeParams: true });

router.get('/next-code', requirePermission('broiler_shed_maintenance.read', 'broiler_shed_maintenance.create'), ctrl.getNextCode);
router.get('/options', requirePermission('broiler_shed_maintenance.read', 'broiler_shed_maintenance.create'), ctrl.getOptions);
router.get('/', requirePermission('broiler_shed_maintenance.read'), ctrl.list);
router.post('/', requirePermission('broiler_shed_maintenance.create'), ctrl.create);
router.get('/:id', requirePermission('broiler_shed_maintenance.read'), ctrl.getById);
router.put('/:id', requirePermission('broiler_shed_maintenance.update'), ctrl.update);
router.post('/:id/submit', requirePermission('broiler_shed_maintenance.create', 'broiler_shed_maintenance.update'), ctrl.submit);
router.post('/:id/approve', requirePermission('broiler_shed_maintenance.approve'), ctrl.approve);
router.post('/:id/reject', requirePermission('broiler_shed_maintenance.approve'), ctrl.reject);
router.get('/:id/history', requirePermission('broiler_shed_maintenance.read'), ctrl.getHistory);

export default router;

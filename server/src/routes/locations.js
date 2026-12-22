import express from 'express';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';
import * as locationController from '../controllers/locationController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('ledgers.read', 'companies.read'), locationController.getNextLocationCode);
router.get('/', requirePermission('ledgers.read', 'companies.read'), locationController.listLocations);
router.get('/:id', requirePermission('ledgers.read', 'companies.read'), locationController.getLocationById);
router.post('/', requirePermission('ledgers.create', 'branches.create'), locationController.createLocation);
router.put('/:id', requirePermission('ledgers.update', 'branches.update'), locationController.updateLocation);
router.patch('/:id/toggle-status', requirePermission('ledgers.update', 'branches.update'), locationController.toggleLocationStatus);
router.delete('/:id', requirePermission('ledgers.delete', 'branches.delete'), locationController.deleteLocation);

export default router;

import express from 'express';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';
import * as locationController from '../controllers/locationController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

router.get('/next-code', requirePermission('ledgers.read', 'companies.read'), locationController.getNextLocationCode);
router.get('/', requirePermission('ledgers.read', 'companies.read'), locationController.listLocations);
router.get('/:id', requirePermission('ledgers.read', 'companies.read'), locationController.getLocationById);
router.post('/', requirePermission('ledgers.create', 'branches.create'), locationController.createLocation);
router.put('/:id', requirePermission('ledgers.update', 'branches.update'), locationController.updateLocation);
router.patch('/:id/toggle-status', requirePermission('ledgers.update', 'branches.update'), locationController.toggleLocationStatus);
router.delete('/:id', requirePermission('ledgers.delete', 'branches.delete'), locationController.deleteLocation);

export default router;

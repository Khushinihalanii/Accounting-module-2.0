import express from 'express';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';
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

router.get('/next-code', locationController.getNextLocationCode);
router.get('/', locationController.listLocations);
router.get('/:id', locationController.getLocationById);
router.post('/', locationController.createLocation);
router.put('/:id', locationController.updateLocation);
router.patch('/:id/toggle-status', locationController.toggleLocationStatus);
router.delete('/:id', locationController.deleteLocation);

export default router;

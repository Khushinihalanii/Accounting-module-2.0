import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireCompanyAccess } from '../middleware/companyAccess.js';
import * as locationController from '../controllers/locationController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess);

router.get('/next-code', locationController.getNextLocationCode);
router.get('/', locationController.listLocations);
router.get('/:id', locationController.getLocationById);
router.post('/', locationController.createLocation);
router.put('/:id', locationController.updateLocation);
router.patch('/:id/toggle-status', locationController.toggleLocationStatus);
router.delete('/:id', locationController.deleteLocation);

export default router;

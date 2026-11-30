import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireCompanyAccess } from '../middleware/companyAccess.js';
import * as gstConfigurationController from '../controllers/gstConfigurationController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess);

router.get('/next-code', gstConfigurationController.getNextTaxCode);
router.get('/', gstConfigurationController.listGstConfigurations);
router.get('/:id', gstConfigurationController.getGstConfigurationById);
router.post('/', gstConfigurationController.createGstConfiguration);
router.put('/:id', gstConfigurationController.updateGstConfiguration);
router.patch('/:id/toggle-status', gstConfigurationController.toggleGstConfigurationStatus);
router.delete('/:id', gstConfigurationController.deleteGstConfiguration);

export default router;

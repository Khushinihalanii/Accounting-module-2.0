import express from 'express';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';
import * as gstConfigurationController from '../controllers/gstConfigurationController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

router.get('/next-code', gstConfigurationController.getNextTaxCode);
router.get('/', gstConfigurationController.listGstConfigurations);
router.get('/:id', gstConfigurationController.getGstConfigurationById);
router.post('/', gstConfigurationController.createGstConfiguration);
router.put('/:id', gstConfigurationController.updateGstConfiguration);
router.patch('/:id/toggle-status', gstConfigurationController.toggleGstConfigurationStatus);
router.delete('/:id', gstConfigurationController.deleteGstConfiguration);

export default router;

import express from 'express';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';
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

router.get('/next-code', requirePermission('tds_configuration.read', 'ledgers.read', 'companies.read'), gstConfigurationController.getNextTaxCode);
router.get('/', requirePermission('tds_configuration.read', 'ledgers.read', 'companies.read'), gstConfigurationController.listGstConfigurations);
router.get('/:id', requirePermission('tds_configuration.read', 'ledgers.read', 'companies.read'), gstConfigurationController.getGstConfigurationById);
router.post('/', requirePermission('tds_configuration.create', 'ledgers.create'), gstConfigurationController.createGstConfiguration);
router.put('/:id', requirePermission('tds_configuration.update', 'ledgers.update'), gstConfigurationController.updateGstConfiguration);
router.patch('/:id/toggle-status', requirePermission('tds_configuration.update', 'ledgers.update'), gstConfigurationController.toggleGstConfigurationStatus);
router.delete('/:id', requirePermission('tds_configuration.delete', 'ledgers.delete'), gstConfigurationController.deleteGstConfiguration);

export default router;

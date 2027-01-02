import { Router } from 'express';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';
import {
  getNextCodeHandler,
  getOptionsHandler,
  getDropdownHandler,
  lookupIfscHandler,
  listHandler,
  getByIdHandler,
  createHandler,
  updateHandler,
  toggleStatusHandler,
} from '../controllers/serviceProviderController.js';
import { deleteMasterHandler } from '../controllers/masterDeleteController.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('service_providers.read', 'service_providers.create'), getNextCodeHandler);
router.get('/options', requirePermission('service_providers.read', 'service_providers.create', 'service_providers.update'), getOptionsHandler);
router.get('/dropdown', requirePermission('service_providers.read', 'vouchers.read', 'ledgers.read'), getDropdownHandler);
router.get('/ifsc/:ifscCode', requirePermission('service_providers.read', 'service_providers.create', 'service_providers.update'), lookupIfscHandler);

router.get('/', requirePermission('service_providers.read'), listHandler);
router.post('/', requirePermission('service_providers.create'), createHandler);
router.get('/:id', requirePermission('service_providers.read'), getByIdHandler);
router.put('/:id', requirePermission('service_providers.update'), updateHandler);
router.patch('/:id', requirePermission('service_providers.update'), updateHandler);
router.patch('/:id/status', requirePermission('service_providers.disable'), toggleStatusHandler);
router.delete('/:id', requirePermission('service_providers.disable'), deleteMasterHandler('serviceProvider'));

export default router;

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
} from '../controllers/sundryCreditorController.js';
import { deleteMasterHandler } from '../controllers/masterDeleteController.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('sundry_creditors.read', 'sundry_creditors.create'), getNextCodeHandler);
router.get('/options', requirePermission('sundry_creditors.read', 'sundry_creditors.create', 'sundry_creditors.update'), getOptionsHandler);
router.get('/dropdown', requirePermission('sundry_creditors.read', 'vouchers.read', 'ledgers.read'), getDropdownHandler);
router.get('/ifsc/:ifscCode', requirePermission('sundry_creditors.read', 'sundry_creditors.create', 'sundry_creditors.update'), lookupIfscHandler);

router.get('/', requirePermission('sundry_creditors.read'), listHandler);
router.post('/', requirePermission('sundry_creditors.create'), createHandler);
router.get('/:id', requirePermission('sundry_creditors.read'), getByIdHandler);
router.put('/:id', requirePermission('sundry_creditors.update'), updateHandler);
router.patch('/:id', requirePermission('sundry_creditors.update'), updateHandler);
router.patch('/:id/status', requirePermission('sundry_creditors.disable'), toggleStatusHandler);
router.delete('/:id', requirePermission('sundry_creditors.disable'), deleteMasterHandler('sundryCreditor'));

export default router;

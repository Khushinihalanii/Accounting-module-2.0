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
} from '../controllers/sundryDebtorController.js';
import { deleteMasterHandler } from '../controllers/masterDeleteController.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('sundry_debtors.read', 'sundry_debtors.create'), getNextCodeHandler);
router.get('/options', requirePermission('sundry_debtors.read', 'sundry_debtors.create', 'sundry_debtors.update'), getOptionsHandler);
router.get('/dropdown', requirePermission('sundry_debtors.read', 'vouchers.read', 'ledgers.read'), getDropdownHandler);
router.get('/ifsc/:ifscCode', requirePermission('sundry_debtors.read', 'sundry_debtors.create', 'sundry_debtors.update'), lookupIfscHandler);

router.get('/', requirePermission('sundry_debtors.read'), listHandler);
router.post('/', requirePermission('sundry_debtors.create'), createHandler);
router.get('/:id', requirePermission('sundry_debtors.read'), getByIdHandler);
router.put('/:id', requirePermission('sundry_debtors.update'), updateHandler);
router.patch('/:id', requirePermission('sundry_debtors.update'), updateHandler);
router.patch('/:id/status', requirePermission('sundry_debtors.disable'), toggleStatusHandler);
router.delete('/:id', requirePermission('sundry_debtors.disable'), deleteMasterHandler('sundryDebtor'));

export default router;

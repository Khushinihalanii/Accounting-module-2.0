import { Router } from 'express';
import {
  createFinancialProfile,
  listFinancialProfiles,
  getFinancialProfileById,
  updateFinancialProfile,
  toggleProfileStatus,
  deleteFinancialProfile,
  getNextCode,
} from '../controllers/employeeFinancialProfileController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('employees.read', 'employees.create'), getNextCode);
router.get('/', requirePermission('employees.read'), listFinancialProfiles);
router.post('/', requirePermission('employees.create'), createFinancialProfile);
router.get('/:id', requirePermission('employees.read'), getFinancialProfileById);
router.put('/:id', requirePermission('employees.update'), updateFinancialProfile);
router.patch('/:id/status', requirePermission('employees.update'), toggleProfileStatus);
router.delete('/:id', requirePermission('employees.delete'), deleteFinancialProfile);

export default router;

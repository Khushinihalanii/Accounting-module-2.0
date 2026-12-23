import { Router } from 'express';
import {
  createEmployee,
  listEmployees,
  getEmployeeById,
  updateEmployee,
  toggleEmployeeStatus,
  deleteEmployee,
  getNextCode,
  getNextAccountingCode,
  getTdsSections,
  lookupIfsc,
  getReportingManagers,
} from '../controllers/employeeController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('employees.read', 'employees.create'), getNextCode);
router.get('/next-accounting-code', requirePermission('employees.read', 'employees.create'), getNextAccountingCode);
router.get('/tds-sections', requirePermission('employees.read', 'employees.create', 'employees.update'), getTdsSections);
router.get('/ifsc/:ifscCode', requirePermission('employees.read', 'employees.create', 'employees.update'), lookupIfsc);
router.get('/managers', requirePermission('employees.read'), getReportingManagers);

router.get('/', requirePermission('employees.read'), listEmployees);
router.post('/', requirePermission('employees.create'), createEmployee);
router.get('/:id', requirePermission('employees.read'), getEmployeeById);
router.put('/:id', requirePermission('employees.update'), updateEmployee);
router.patch('/:id', requirePermission('employees.update'), updateEmployee);
router.patch('/:id/status', requirePermission('employees.update'), toggleEmployeeStatus);
router.delete('/:id', requirePermission('employees.delete'), deleteEmployee);

export default router;

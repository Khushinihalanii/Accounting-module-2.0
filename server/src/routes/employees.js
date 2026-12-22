import { Router } from 'express';
import {
  createEmployee,
  listEmployees,
  getEmployeeById,
  updateEmployee,
  toggleEmployeeStatus,
  deleteEmployee,
  getNextCode,
  getReportingManagers,
} from '../controllers/employeeController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use(requireCompanyAccess('companyId'));

router.get(
  '/next-code',
  requirePermission('ledgers.read', 'companies.read'),
  getNextCode
);

router.get(
  '/managers',
  requirePermission('ledgers.read', 'companies.read'),
  getReportingManagers
);

router.get(
  '/',
  requirePermission('ledgers.read', 'companies.read'),
  listEmployees
);

router.post(
  '/',
  requirePermission('ledgers.create', 'companies.create'),
  createEmployee
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getEmployeeById
);

router.put(
  '/:id',
  requirePermission('ledgers.update', 'companies.update'),
  updateEmployee
);

router.patch(
  '/:id',
  requirePermission('ledgers.update', 'companies.update'),
  updateEmployee
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update', 'companies.update'),
  toggleEmployeeStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete', 'companies.update'),
  deleteEmployee
);

export default router;

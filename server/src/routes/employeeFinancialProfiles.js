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

router.get(
  '/next-code',
  requirePermission('ledgers.read', 'companies.read'),
  getNextCode
);

router.get(
  '/',
  requirePermission('ledgers.read', 'companies.read'),
  listFinancialProfiles
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createFinancialProfile
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getFinancialProfileById
);

router.put(
  '/:id',
  requirePermission('ledgers.update'),
  updateFinancialProfile
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update'),
  toggleProfileStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteFinancialProfile
);

export default router;

import { Router } from 'express';
import {
  createContractor,
  listContractors,
  getContractorById,
  updateContractor,
  toggleContractorStatus,
  deleteContractor,
  getNextCode,
} from '../controllers/contractorController.js';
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
  listContractors
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createContractor
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getContractorById
);

router.put(
  '/:id',
  requirePermission('ledgers.update'),
  updateContractor
);

router.patch(
  '/:id',
  requirePermission('ledgers.update'),
  updateContractor
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update'),
  toggleContractorStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteContractor
);

export default router;

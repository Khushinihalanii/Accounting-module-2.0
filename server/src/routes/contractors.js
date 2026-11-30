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

// Allow access when companyId is present in params, headers, or body
router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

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

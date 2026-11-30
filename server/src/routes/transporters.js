import { Router } from 'express';
import {
  createTransporter,
  listTransporters,
  getTransporterById,
  updateTransporter,
  toggleTransporterStatus,
  deleteTransporter,
  getNextCode,
} from '../controllers/transporterController.js';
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
  listTransporters
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createTransporter
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getTransporterById
);

router.put(
  '/:id',
  requirePermission('ledgers.update'),
  updateTransporter
);

router.patch(
  '/:id',
  requirePermission('ledgers.update'),
  updateTransporter
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update'),
  toggleTransporterStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteTransporter
);

export default router;

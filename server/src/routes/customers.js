import { Router } from 'express';
import {
  createCustomer,
  listCustomers,
  getCustomerById,
  updateCustomer,
  toggleCustomerStatus,
  deleteCustomer,
  getNextCode,
  getBuyerHierarchy,
  getSubBuyers,
  getConsolidatedBalance,
} from '../controllers/customerController.js';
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
  '/buyer-hierarchy',
  requirePermission('ledgers.read', 'companies.read'),
  getBuyerHierarchy
);

router.get(
  '/',
  requirePermission('ledgers.read', 'companies.read'),
  listCustomers
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createCustomer
);

router.get(
  '/:id/sub-buyers',
  requirePermission('ledgers.read', 'companies.read'),
  getSubBuyers
);

router.get(
  '/:id/consolidated-balance',
  requirePermission('ledgers.read', 'companies.read'),
  getConsolidatedBalance
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getCustomerById
);

router.put(
  '/:id',
  requirePermission('ledgers.update'),
  updateCustomer
);

router.patch(
  '/:id',
  requirePermission('ledgers.update'),
  updateCustomer
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update'),
  toggleCustomerStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteCustomer
);

export default router;

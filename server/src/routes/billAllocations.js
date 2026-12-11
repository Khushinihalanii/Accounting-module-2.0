import { Router } from 'express';
import {
  getPartyBills,
  toggleHold,
  allocateBills,
  revertAllocation,
  getAllocationHistory,
  getNextDocumentNumber,
} from '../controllers/billAllocationController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

// Preview next auto-generated Allocation Document Number
router.get(
  '/next-document-number',
  requirePermission('bill_allocations.read', 'vouchers.read', 'ledgers.read'),
  getNextDocumentNumber
);

// Get bills and advances for a party ledger
router.get(
  '/parties/:partyId/bills',
  requirePermission('bill_allocations.read', 'vouchers.read', 'ledgers.read'),
  getPartyBills
);

// Toggle payment hold on a voucher / bill
router.post(
  '/vouchers/:voucherId/hold',
  requirePermission('bill_allocations.hold', 'vouchers.update'),
  toggleHold
);

// Execute manual allocation
router.post(
  '/allocate',
  requirePermission('bill_allocations.allocate', 'vouchers.create', 'vouchers.update'),
  allocateBills
);

// Revert a previous manual allocation
router.post(
  '/:id/revert',
  requirePermission('bill_allocations.revert', 'vouchers.update', 'vouchers.delete'),
  revertAllocation
);

// Get allocation history for a party
router.get(
  '/parties/:partyId/history',
  requirePermission('bill_allocations.read', 'vouchers.read', 'ledgers.read'),
  getAllocationHistory
);

export default router;

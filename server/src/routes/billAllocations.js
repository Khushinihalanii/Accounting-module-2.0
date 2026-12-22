import { Router } from 'express';
import {
  getPartyBills,
  toggleHold,
  allocateBills,
  revertAllocation,
  getAllocationHistory,
  getNextDocumentNumber,
} from '../controllers/billAllocationController.js';
import { authenticate, requirePermission, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use(requireCompanyAccess('companyId'));
router.use(requireBranchAccess({ required: false, allowConsolidated: true }));

function rejectIfExplicitlyRevoked(permKey) {
  return (req, res, next) => {
    if (!req.isSuperAdmin && req.revokedPermissions instanceof Set && req.revokedPermissions.has(permKey)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: `Forbidden. Permission "${permKey}" has been explicitly revoked.` },
      });
    }
    return next();
  };
}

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
  rejectIfExplicitlyRevoked('bill_allocations.hold'),
  requirePermission('bill_allocations.hold', 'vouchers.update'),
  toggleHold
);

// Execute manual allocation
router.post(
  '/allocate',
  rejectIfExplicitlyRevoked('bill_allocations.allocate'),
  requirePermission('bill_allocations.allocate', 'vouchers.create', 'vouchers.update'),
  allocateBills
);

// Revert a previous manual allocation
router.post(
  '/:id/revert',
  rejectIfExplicitlyRevoked('bill_allocations.revert'),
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

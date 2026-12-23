import { Router } from 'express';
import {
  createCustomer,
  listCustomers,
  getCustomerById,
  updateCustomer,
  toggleCustomerStatus,
  deleteCustomer,
  getNextCode,
  getNextAccountingCode,
  getBuyerDropdownData,
  lookupIfsc,
  listBuyerProfiles,
  getBuyerProfile,
  createBuyerProfileHandler,
  updateBuyerProfileHandler,
  approveCreditLimitHandler,
  deleteBuyerProfileHandler,
  getBuyerHierarchy,
  getSubBuyers,
  getConsolidatedBalance,
} from '../controllers/customerController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Buyer Profile dedicated endpoints (using dedicated buyers.* RBAC permissions)
router.get('/next-accounting-code', requirePermission('buyers.read', 'buyers.create'), getNextAccountingCode);
router.get('/buyer-profile-options', requirePermission('buyers.read', 'buyers.create', 'buyers.update'), getBuyerDropdownData);
router.get('/ifsc/:ifscCode', requirePermission('buyers.read', 'buyers.create', 'buyers.update'), lookupIfsc);
router.get('/buyer-profiles', requirePermission('buyers.read'), listBuyerProfiles);
router.post('/buyer-profiles', requirePermission('buyers.create'), createBuyerProfileHandler);
router.get('/buyer-profiles/:id', requirePermission('buyers.read'), getBuyerProfile);
router.put('/buyer-profiles/:id', requirePermission('buyers.update'), updateBuyerProfileHandler);
router.patch('/buyer-profiles/:id', requirePermission('buyers.update'), updateBuyerProfileHandler);
router.patch('/buyer-profiles/:id/credit-approval', requirePermission('buyers.approve_credit'), approveCreditLimitHandler);
router.delete('/buyer-profiles/:id', requirePermission('buyers.delete'), deleteBuyerProfileHandler);

// Existing Customer endpoints (preserved for backward compatibility, now gated by buyers.* permissions)
router.get('/next-code', requirePermission('buyers.read', 'buyers.create'), getNextCode);
router.get('/buyer-hierarchy', requirePermission('buyers.read'), getBuyerHierarchy);
router.get('/', requirePermission('buyers.read'), listCustomers);
router.post('/', requirePermission('buyers.create'), createCustomer);
router.get('/:id/sub-buyers', requirePermission('buyers.read'), getSubBuyers);
router.get('/:id/consolidated-balance', requirePermission('buyers.read'), getConsolidatedBalance);
router.get('/:id', requirePermission('buyers.read'), getCustomerById);
router.put('/:id', requirePermission('buyers.update'), updateCustomer);
router.patch('/:id', requirePermission('buyers.update'), updateCustomer);
router.patch('/:id/status', requirePermission('buyers.update'), toggleCustomerStatus);
router.delete('/:id', requirePermission('buyers.delete'), deleteCustomer);

export default router;

import { Router } from 'express';
import {
  createVendor,
  listVendors,
  getVendorById,
  updateVendor,
  toggleVendorStatus,
  deleteVendor,
  getNextCode,
  getNextAccountingCode,
  getSupplierOptions,
  getSupplierDropdown,
  lookupIfsc,
  listSupplierProfilesHandler,
  getSupplierProfileHandler,
  createSupplierProfileHandler,
  updateSupplierProfileHandler,
  toggleSupplierStatusHandler,
} from '../controllers/vendorController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Supplier Profile endpoints (dedicated suppliers.* RBAC)
router.get('/next-accounting-code', requirePermission('suppliers.read', 'suppliers.create'), getNextAccountingCode);
router.get('/supplier-profile-options', requirePermission('suppliers.read', 'suppliers.create', 'suppliers.update'), getSupplierOptions);
router.get('/dropdown', requirePermission('suppliers.read', 'vouchers.read', 'ledgers.read'), getSupplierDropdown);
router.get('/ifsc/:ifscCode', requirePermission('suppliers.read', 'suppliers.create', 'suppliers.update'), lookupIfsc);
router.get('/supplier-profiles', requirePermission('suppliers.read'), listSupplierProfilesHandler);
router.post('/supplier-profiles', requirePermission('suppliers.create'), createSupplierProfileHandler);
router.get('/supplier-profiles/:id', requirePermission('suppliers.read'), getSupplierProfileHandler);
router.put('/supplier-profiles/:id', requirePermission('suppliers.update'), updateSupplierProfileHandler);
router.patch('/supplier-profiles/:id', requirePermission('suppliers.update'), updateSupplierProfileHandler);
router.patch('/supplier-profiles/:id/status', requirePermission('suppliers.update'), toggleSupplierStatusHandler);

// Existing Vendor endpoints (preserved for backward compatibility)
router.get('/next-code', requirePermission('suppliers.read', 'suppliers.create'), getNextCode);
router.get('/', requirePermission('suppliers.read'), listVendors);
router.post('/', requirePermission('suppliers.create'), createVendor);
router.get('/:id', requirePermission('suppliers.read'), getVendorById);
router.put('/:id', requirePermission('suppliers.update'), updateVendor);
router.patch('/:id', requirePermission('suppliers.update'), updateVendor);
router.patch('/:id/status', requirePermission('suppliers.update'), toggleVendorStatus);
router.delete('/:id', requirePermission('suppliers.delete'), deleteVendor);

export default router;

import { successResponse, errorResponse } from '../utils/response.js';
import { hasEffectivePermission } from '../utils/branchAccess.js';
import {
  createVendor as serviceCreateVendor,
  listVendors as serviceListVendors,
  getVendorById as serviceGetVendorById,
  updateVendor as serviceUpdateVendor,
  toggleVendorStatus as serviceToggleVendorStatus,
  deleteVendor as serviceDeleteVendor,
  getNextVendorCode as serviceGetNextVendorCode,
} from '../services/vendorService.js';
import {
  getNextSupplierAccountingCode as serviceGetNextSupplierAccountingCode,
  getSupplierProfileDropdownData as serviceGetSupplierProfileDropdownData,
  getActiveSupplierDropdown as serviceGetActiveSupplierDropdown,
  lookupSupplierIFSC as serviceLookupSupplierIFSC,
  createSupplierProfile as serviceCreateSupplierProfile,
  getSupplierProfileById as serviceGetSupplierProfileById,
  listSupplierProfiles as serviceListSupplierProfiles,
  updateSupplierProfile as serviceUpdateSupplierProfile,
  toggleSupplierProfileStatus as serviceToggleSupplierProfileStatus,
} from '../services/supplierProfileService.js';

function resolveCompanyId(req) {
  return (
    req.params.companyId ||
    req.body.companyId ||
    req.query.companyId ||
    req.headers['x-company-id'] ||
    null
  );
}

/**
 * Get next available vendor code
 */
export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const branchId = req.query.branchId || req.query.branch || null;
    const nextCode = await serviceGetNextVendorCode(companyId, branchId);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new Vendor
 */
export async function createVendor(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const vendor = await serviceCreateVendor(companyId, req.body, req.user?._id, {
      canEditOpeningBalance: hasEffectivePermission(req, 'ledgers.update'),
    });
    return successResponse(res, vendor, 'Vendor created successfully.', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * List vendors with filtering, search, and pagination
 */
export async function listVendors(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceListVendors(companyId, req.query);
    return successResponse(res, result);
  } catch (error) {
    next(error);
  }
}

/**
 * Get vendor details by ID
 */
export async function getVendorById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const vendor = await serviceGetVendorById(companyId, id);
    return successResponse(res, vendor);
  } catch (error) {
    next(error);
  }
}

/**
 * Update an existing vendor
 */
export async function updateVendor(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const vendor = await serviceUpdateVendor(companyId, id, req.body, req.user?._id, {
      canEditOpeningBalance: hasEffectivePermission(req, 'ledgers.update'),
    });
    return successResponse(res, vendor, 'Vendor updated successfully.');
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle vendor status (Active/Inactive)
 */
export async function toggleVendorStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const vendor = await serviceToggleVendorStatus(companyId, id, req.user?._id);
    return successResponse(
      res,
      vendor,
      `Vendor status changed to ${vendor.status}.`
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a vendor
 */
export async function deleteVendor(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceDeleteVendor(companyId, id, req.user?._id);
    return successResponse(res, result, result.message);
  } catch (error) {
    next(error);
  }
}

export async function getNextAccountingCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const nextAccountingCode = await serviceGetNextSupplierAccountingCode(companyId);
    return successResponse(res, { nextAccountingCode });
  } catch (error) {
    next(error);
  }
}

export async function getSupplierOptions(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const data = await serviceGetSupplierProfileDropdownData(companyId);
    return successResponse(res, data);
  } catch (error) {
    next(error);
  }
}

export async function getSupplierDropdown(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const suppliers = await serviceGetActiveSupplierDropdown(companyId, req.query.search || '');
    return successResponse(res, { suppliers });
  } catch (error) {
    next(error);
  }
}

export async function lookupIfsc(req, res, next) {
  try {
    const result = await serviceLookupSupplierIFSC(req.params.ifscCode);
    return successResponse(res, result, 'IFSC lookup successful.');
  } catch (error) {
    if (error?.code === 'INVALID_IFSC' || error?.code === 'IFSC_NOT_FOUND' || error?.code === 'IFSC_LOOKUP_UNAVAILABLE') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400, error.details || null);
    }
    next(error);
  }
}

export async function listSupplierProfilesHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const data = await serviceListSupplierProfiles(companyId, req.query);
    return successResponse(res, data);
  } catch (error) {
    next(error);
  }
}

export async function getSupplierProfileHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const supplier = await serviceGetSupplierProfileById(companyId, req.params.id);
    return successResponse(res, supplier);
  } catch (error) {
    next(error);
  }
}

export async function createSupplierProfileHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const supplier = await serviceCreateSupplierProfile(companyId, req.body, req.user?._id);
    return successResponse(res, supplier, 'Supplier Profile created successfully.', 201);
  } catch (error) {
    if (error?.code === 'VALIDATION_ERROR' || error?.code === 'DUPLICATE_SUPPLIER_PAN' || error?.code === 'DUPLICATE_ACCOUNTING_CODE') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400, error.details || null);
    }
    next(error);
  }
}

export async function updateSupplierProfileHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const supplier = await serviceUpdateSupplierProfile(companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, supplier, 'Supplier Profile updated successfully.');
  } catch (error) {
    if (error?.code === 'VALIDATION_ERROR' || error?.code === 'DUPLICATE_SUPPLIER_PAN' || error?.code === 'DUPLICATE_ACCOUNTING_CODE') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400, error.details || null);
    }
    next(error);
  }
}

export async function toggleSupplierStatusHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const supplier = await serviceToggleSupplierProfileStatus(companyId, req.params.id, req.user?._id);
    return successResponse(res, supplier, `Supplier marked ${supplier.status}.`);
  } catch (error) {
    next(error);
  }
}

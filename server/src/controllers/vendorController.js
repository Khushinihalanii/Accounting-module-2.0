import { successResponse, errorResponse } from '../utils/response.js';
import {
  createVendor as serviceCreateVendor,
  listVendors as serviceListVendors,
  getVendorById as serviceGetVendorById,
  updateVendor as serviceUpdateVendor,
  toggleVendorStatus as serviceToggleVendorStatus,
  deleteVendor as serviceDeleteVendor,
  getNextVendorCode as serviceGetNextVendorCode,
} from '../services/vendorService.js';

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
    const vendor = await serviceCreateVendor(companyId, req.body, req.user?._id);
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
    const vendor = await serviceUpdateVendor(companyId, id, req.body, req.user?._id);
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

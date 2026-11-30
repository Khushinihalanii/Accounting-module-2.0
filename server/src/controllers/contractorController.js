import { successResponse, errorResponse } from '../utils/response.js';
import {
  createContractor as serviceCreateContractor,
  listContractors as serviceListContractors,
  getContractorById as serviceGetContractorById,
  updateContractor as serviceUpdateContractor,
  toggleContractorStatus as serviceToggleContractorStatus,
  deleteContractor as serviceDeleteContractor,
  getNextContractorCode as serviceGetNextContractorCode,
} from '../services/contractorService.js';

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
 * Get next available contractor code preview (e.g. CON-0001)
 */
export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const nextCode = await serviceGetNextContractorCode(companyId);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new Contractor
 */
export async function createContractor(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const contractor = await serviceCreateContractor(companyId, req.body, req.user?._id);
    return successResponse(res, contractor, 'Contractor created successfully.', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * List contractors with filtering, search, and pagination
 */
export async function listContractors(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceListContractors(companyId, req.query);
    return successResponse(res, result);
  } catch (error) {
    next(error);
  }
}

/**
 * Get contractor details by ID
 */
export async function getContractorById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const contractor = await serviceGetContractorById(companyId, id);
    return successResponse(res, contractor);
  } catch (error) {
    next(error);
  }
}

/**
 * Update an existing contractor
 */
export async function updateContractor(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const contractor = await serviceUpdateContractor(companyId, id, req.body, req.user?._id);
    return successResponse(res, contractor, 'Contractor updated successfully.');
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle contractor status (Active <-> Inactive)
 */
export async function toggleContractorStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const contractor = await serviceToggleContractorStatus(companyId, id, req.user?._id);
    return successResponse(
      res,
      contractor,
      `Contractor is now ${contractor.status}.`
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a contractor
 */
export async function deleteContractor(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceDeleteContractor(companyId, id);
    return successResponse(res, result, 'Contractor deleted successfully.');
  } catch (error) {
    next(error);
  }
}

import { successResponse, errorResponse } from '../utils/response.js';
import {
  createTransporter as serviceCreateTransporter,
  listTransporters as serviceListTransporters,
  getTransporterById as serviceGetTransporterById,
  updateTransporter as serviceUpdateTransporter,
  toggleTransporterStatus as serviceToggleTransporterStatus,
  deleteTransporter as serviceDeleteTransporter,
  getNextTransporterCode as serviceGetNextTransporterCode,
} from '../services/transporterService.js';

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
 * Get next available transporter code preview (e.g. TRN-0001)
 */
export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const nextCode = await serviceGetNextTransporterCode(companyId);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new Transporter
 */
export async function createTransporter(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const transporter = await serviceCreateTransporter(companyId, req.body, req.user?._id);
    return successResponse(res, transporter, 'Transporter created successfully.', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * List transporters with filtering, search, and pagination
 */
export async function listTransporters(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceListTransporters(companyId, req.query);
    return successResponse(res, result);
  } catch (error) {
    next(error);
  }
}

/**
 * Get transporter details by ID
 */
export async function getTransporterById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const transporter = await serviceGetTransporterById(companyId, id);
    return successResponse(res, transporter);
  } catch (error) {
    next(error);
  }
}

/**
 * Update an existing transporter
 */
export async function updateTransporter(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const transporter = await serviceUpdateTransporter(companyId, id, req.body, req.user?._id);
    return successResponse(res, transporter, 'Transporter updated successfully.');
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle transporter status (Active <-> Inactive)
 */
export async function toggleTransporterStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const transporter = await serviceToggleTransporterStatus(companyId, id, req.user?._id);
    return successResponse(
      res,
      transporter,
      `Transporter is now ${transporter.status}.`
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a transporter
 */
export async function deleteTransporter(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceDeleteTransporter(companyId, id);
    return successResponse(res, result, 'Transporter deleted successfully.');
  } catch (error) {
    next(error);
  }
}

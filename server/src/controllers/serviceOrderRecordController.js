import { successResponse, errorResponse } from '../utils/response.js';
import {
  calculateGstAndTds,
  getNextSorNumber,
  createServiceOrderRecord,
  listServiceOrderRecords,
  getServiceOrderRecordById,
  updateServiceOrderRecord,
  approveServiceOrderRecord,
  cancelServiceOrderRecord,
} from '../services/serviceOrderRecordService.js';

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
 * List Service Order Records with pagination & filters
 */
export async function list(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await listServiceOrderRecords(companyId, req.query);
    return successResponse(res, result.records, 'Service Order Records retrieved successfully', 200, {
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get Service Order Record by ID
 */
export async function getById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and SOR ID are required.', 'VALIDATION_ERROR', 400);
    }
    const record = await getServiceOrderRecordById(companyId, id);
    if (!record) {
      return errorResponse(res, 'Service Order Record not found.', 'NOT_FOUND', 404);
    }
    return successResponse(res, record, 'Service Order Record retrieved successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new Service Order Record
 */
export async function create(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const record = await createServiceOrderRecord(companyId, req.body, req.user?._id);
    return successResponse(res, record, 'Service Order Record created successfully', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * Update a draft Service Order Record
 */
export async function update(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and SOR ID are required.', 'VALIDATION_ERROR', 400);
    }
    const updated = await updateServiceOrderRecord(companyId, id, req.body, req.user?._id);
    return successResponse(res, updated, 'Service Order Record updated successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * Approve a Service Order Record
 */
export async function approve(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and SOR ID are required.', 'VALIDATION_ERROR', 400);
    }
    const approved = await approveServiceOrderRecord(companyId, id, req.user?._id, req.body.remarks);
    return successResponse(res, approved, 'Service Order Record approved successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * Cancel a Service Order Record
 */
export async function cancel(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and SOR ID are required.', 'VALIDATION_ERROR', 400);
    }
    const cancelled = await cancelServiceOrderRecord(
      companyId,
      id,
      req.user?._id,
      req.body.cancellationReason
    );
    return successResponse(res, cancelled, 'Service Order Record cancelled successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * Calculate inline GST and TDS
 */
export async function calculateTaxes(req, res, next) {
  try {
    const calculation = calculateGstAndTds(req.body || {});
    return successResponse(res, calculation, 'Taxes and deductions calculated successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * Get next sequential SOR Number
 */
export async function getNextNumber(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const nextNumber = await getNextSorNumber(companyId);
    return successResponse(res, { nextNumber }, 'Next SOR number generated');
  } catch (error) {
    next(error);
  }
}

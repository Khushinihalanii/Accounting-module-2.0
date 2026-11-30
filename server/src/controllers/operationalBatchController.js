import { successResponse, errorResponse } from '../utils/response.js';
import {
  getNextOperationalBatchCode,
  createOperationalBatch as serviceCreateBatch,
  listOperationalBatches as serviceListBatches,
  getOperationalBatchById as serviceGetBatchById,
  updateOperationalBatch as serviceUpdateBatch,
  deleteOperationalBatch as serviceDeleteBatch,
} from '../services/operationalBatchService.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.body.company || req.query.companyId || req.headers['x-company-id'] || null;
}

export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const branchId = req.query.branchId || req.query.branch || null;
    const nextCode = await getNextOperationalBatchCode(companyId, branchId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function createBatch(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const batch = await serviceCreateBatch(companyId, req.body, req.user?._id);
    return successResponse(res, { batch }, 'Operational batch created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function listBatches(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await serviceListBatches(companyId, req.query);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getBatchById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const batch = await serviceGetBatchById(companyId, req.params.id);
    return successResponse(res, { batch });
  } catch (err) {
    next(err);
  }
}

export async function updateBatch(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const batch = await serviceUpdateBatch(companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, { batch }, 'Operational batch updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function deleteBatch(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await serviceDeleteBatch(companyId, req.params.id);
    return successResponse(res, result, result.message);
  } catch (err) {
    next(err);
  }
}

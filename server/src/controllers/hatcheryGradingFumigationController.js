import * as gradingFumigationService from '../services/hatcheryGradingFumigationService.js';
import {
  assertDocumentBranchAccess,
  extractRawBranchParam,
  getCompanyAuthorizedBranchObjectIds,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
} from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

function handleControllerError(res, err, next) {
  if (err?.statusCode) {
    return errorResponse(
      res,
      err.message,
      err.code || 'HATCHERY_GRADING_ERROR',
      err.statusCode,
      err.details || null
    );
  }
  if (err?.code === 11000) {
    const duplicateKey = Object.keys(err.keyPattern || {})[0] || 'record';
    return errorResponse(res, `Duplicate ${duplicateKey} already exists.`, 'DUPLICATE_KEY', 409);
  }
  if (err?.name === 'ValidationError') {
    const firstMsg = Object.values(err.errors || {})[0]?.message || err.message;
    return errorResponse(res, firstMsg, 'VALIDATION_ERROR', 400);
  }
  return next(err);
}

async function resolveReadScope(req) {
  return resolveAuthorizedBranchReadFilter(
    req,
    req.params.companyId,
    extractRawBranchParam(req)
  );
}

async function resolveWriteBranch(req, actionLabel = 'manage hatchery grading & fumigation for') {
  return resolveAuthorizedWritableBranch(
    req,
    req.params.companyId,
    extractRawBranchParam(req, { preferBody: true }),
    { required: true, actionLabel }
  );
}

// --- Egg Grading ---

export async function previewGradingNumber(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await gradingFumigationService.previewGradingNumber(
      req.params.companyId,
      branchId
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listEligibleInwards(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveReadScope(req);
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await gradingFumigationService.listEligibleInwardsForGrading(
      companyId,
      {
        branchId: extractRawBranchParam(req),
        excludeGradingId: req.query?.excludeGradingId,
      },
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listEggGradings(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await gradingFumigationService.listEggGradings(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getEggGrading(req, res, next) {
  try {
    const doc = await gradingFumigationService.getEggGradingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, doc, 'view egg grading records for');
    return successResponse(res, { grading: doc });
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createEggGrading(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'create egg grading records for');
    const grading = await gradingFumigationService.createEggGrading(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { grading }, 'Egg grading recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateEggGrading(req, res, next) {
  try {
    const existing = await gradingFumigationService.getEggGradingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update egg grading records for');
    const grading = await gradingFumigationService.updateEggGrading(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, { grading }, 'Egg grading updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveEggGrading(req, res, next) {
  try {
    const existing = await gradingFumigationService.getEggGradingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'approve egg grading records for');
    const grading = await gradingFumigationService.approveEggGrading(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, { grading }, 'Egg grading approved for setting');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteEggGrading(req, res, next) {
  try {
    const existing = await gradingFumigationService.getEggGradingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'delete egg grading records for');
    const data = await gradingFumigationService.deleteEggGrading(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Egg grading deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Fumigation Logs ---

export async function previewFumigationNumber(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await gradingFumigationService.previewFumigationNumber(
      req.params.companyId,
      branchId
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listFumigations(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await gradingFumigationService.listFumigations(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getFumigation(req, res, next) {
  try {
    const doc = await gradingFumigationService.getFumigationById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, doc, 'view fumigation records for');
    return successResponse(res, { fumigation: doc });
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createFumigation(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'create fumigation logs for');
    const fumigation = await gradingFumigationService.createFumigation(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { fumigation }, 'Fumigation log recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteFumigation(req, res, next) {
  try {
    const existing = await gradingFumigationService.getFumigationById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'delete fumigation logs for');
    const data = await gradingFumigationService.deleteFumigation(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Fumigation log deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

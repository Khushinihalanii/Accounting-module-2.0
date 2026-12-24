import * as incubationService from '../services/hatcheryIncubationService.js';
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
      err.code || 'HATCHERY_INCUBATION_ERROR',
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

async function resolveWriteBranch(req, actionLabel = 'manage incubation operations for') {
  return resolveAuthorizedWritableBranch(
    req,
    req.params.companyId,
    extractRawBranchParam(req, { preferBody: true }),
    { required: true, actionLabel }
  );
}

// --- Incubation Batches ---

export async function previewBatchNumber(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await incubationService.previewBatchNumber(req.params.companyId, branchId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listEligibleGradings(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveReadScope(req);
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await incubationService.listEligibleGradingsForBatch(
      companyId,
      { branchId: extractRawBranchParam(req) },
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getMachineCapacityOverview(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const branchId = readFilter.branch?._id || readFilter.branchIds?.[0] || null;
    const data = await incubationService.getMachineCapacityOverview(
      req.params.companyId,
      branchId
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listBatches(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listIncubationBatches(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getBatchDetail(req, res, next) {
  try {
    const existing = await incubationService.getIncubationBatchById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'view incubation batch details for');
    const data = await incubationService.getIncubationBatchDetail(
      req.params.companyId,
      req.params.id
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createBatch(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'create incubation batches for');
    const batch = await incubationService.createIncubationBatch(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { batch }, 'Incubation batch created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function transitionLifecycle(req, res, next) {
  try {
    const existing = await incubationService.getIncubationBatchById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update lifecycle status for');
    const batch = await incubationService.transitionBatchLifecycle(
      req.params.companyId,
      req.params.id,
      req.body?.lifecycleStatus || req.body?.targetStatus,
      req.user?._id,
      req.body?.remarks || ''
    );
    return successResponse(res, { batch }, `Batch moved to ${batch.lifecycleStatus}`);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteBatch(req, res, next) {
  try {
    const existing = await incubationService.getIncubationBatchById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'delete incubation batches for');
    const data = await incubationService.deleteIncubationBatch(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Incubation batch deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Setter Loading ---

export async function listSetterLoadings(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listSetterLoadings(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createSetterLoading(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'record setter loading for');
    const data = await incubationService.createSetterLoading(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Setter loading recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Daily Machine Environment Logs ---

export async function listEnvironmentLogs(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listEnvironmentLogs(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createEnvironmentLog(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'record machine environment logs for');
    const log = await incubationService.createEnvironmentLog(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { log }, 'Environment log recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Candling & Fertility Audit ---

export async function listCandlingAudits(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listCandlingAudits(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createCandlingAudit(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'record candling audits for');
    const data = await incubationService.createCandlingAudit(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Candling & fertility audit recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Hatcher Transfer ---

export async function listHatcherTransfers(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listHatcherTransfers(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createHatcherTransfer(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'record hatcher transfers for');
    const data = await incubationService.createHatcherTransfer(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Hatcher transfer recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Chick Pullout & Grading ---

export async function listPullouts(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listPullouts(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createPullout(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'record chick pullouts for');
    const data = await incubationService.createPullout(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Chick pullout & grading recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updatePullout(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'correct chick pullouts for');
    const data = await incubationService.updatePullout(
      req.params.companyId,
      branchDoc,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Chick pullout correction saved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Vaccination & Packing ---

export async function listVaccinationPackings(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listVaccinationPackings(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createVaccinationPacking(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'record vaccination and packing for');
    const data = await incubationService.createVaccinationPacking(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(
      res,
      data,
      'Vaccination and packing recorded successfully',
      201
    );
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateVaccinationPacking(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'correct vaccination and packing for');
    const data = await incubationService.updateVaccinationPacking(
      req.params.companyId,
      branchDoc,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(
      res,
      data,
      'Vaccination and packing correction saved successfully'
    );
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- DOC Dispatch ---

export async function previewDocDispatchNumber(req, res, next) {
  try {
    const branchId = req.query.branchId || req.branchScope?.defaultBranchId || null;
    const data = await incubationService.previewDocDispatchNumber(
      req.params.companyId,
      branchId
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listDocDispatches(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await incubationService.listDocDispatches(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createDocDispatch(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'dispatch day-old chicks for');
    const data = await incubationService.createDocDispatch(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'DOC dispatch recorded successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateDocDispatch(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req, 'update DOC dispatch details for');
    const data = await incubationService.updateDocDispatch(
      req.params.companyId,
      branchDoc,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'DOC dispatch updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

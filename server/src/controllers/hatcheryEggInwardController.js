import * as hatcheryEggInwardService from '../services/hatcheryEggInwardService.js';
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
      err.code || 'HATCHERY_INWARD_ERROR',
      err.statusCode,
      err.details || null
    );
  }
  if (err?.code === 11000) {
    if (err?.keyPattern?.breederDispatch) {
      return errorResponse(
        res,
        'This Breeder Egg Dispatch already has an active Hatchery Egg Inward record.',
        'DUPLICATE_DISPATCH_INWARD',
        409
      );
    }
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
  const companyId = req.params.companyId;
  const rawBranch = extractRawBranchParam(req);
  return resolveAuthorizedBranchReadFilter(req, companyId, rawBranch);
}

async function resolveWriteBranch(req) {
  const companyId = req.params.companyId;
  const rawBranch = extractRawBranchParam(req, { preferBody: true });
  return resolveAuthorizedWritableBranch(req, companyId, rawBranch, {
    required: true,
    actionLabel: 'manage hatchery egg inward records for',
  });
}

export async function previewInwardNumber(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await hatcheryEggInwardService.previewInwardNumber(req.params.companyId, branchId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getMasterOptions(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveReadScope(req);
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await hatcheryEggInwardService.getInwardMasterOptions(
      companyId,
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listEligibleDispatches(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveReadScope(req);
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await hatcheryEggInwardService.listEligibleDispatches(
      companyId,
      {
        branchId: extractRawBranchParam(req),
        excludeInwardId: req.query?.excludeInwardId,
      },
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listEggInwards(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await hatcheryEggInwardService.listEggInwards(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getEggInward(req, res, next) {
  try {
    const doc = await hatcheryEggInwardService.getEggInwardById(req.params.companyId, req.params.id);
    assertDocumentBranchAccess(req, doc, 'view hatchery egg inward records for');
    return successResponse(res, { inward: doc });
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createEggInward(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req);
    const inward = await hatcheryEggInwardService.createEggInward(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { inward }, 'Hatching egg inward created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateEggInward(req, res, next) {
  try {
    const existing = await hatcheryEggInwardService.getEggInwardById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update hatchery egg inward records for');
    const inward = await hatcheryEggInwardService.updateEggInward(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, { inward }, 'Hatching egg inward updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function submitEggInward(req, res, next) {
  try {
    const existing = await hatcheryEggInwardService.getEggInwardById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'submit hatchery egg inward records for');
    const inward = await hatcheryEggInwardService.submitEggInward(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, { inward }, 'Hatching egg inward submitted for approval');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveEggInward(req, res, next) {
  try {
    const existing = await hatcheryEggInwardService.getEggInwardById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'approve hatchery egg inward records for');
    const inward = await hatcheryEggInwardService.approveEggInward(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, { inward }, 'Hatching egg inward approved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function rejectEggInward(req, res, next) {
  try {
    const existing = await hatcheryEggInwardService.getEggInwardById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'reject hatchery egg inward records for');
    const inward = await hatcheryEggInwardService.rejectEggInward(
      req.params.companyId,
      req.params.id,
      req.body?.reason ?? req.body?.rejectionReason ?? '',
      req.user?._id
    );
    return successResponse(res, { inward }, 'Hatching egg inward rejected');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteEggInward(req, res, next) {
  try {
    const existing = await hatcheryEggInwardService.getEggInwardById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'delete hatchery egg inward records for');
    const data = await hatcheryEggInwardService.deleteEggInward(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Draft hatching egg inward deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

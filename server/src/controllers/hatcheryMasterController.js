import * as hatcheryMasterService from '../services/hatcheryMasterService.js';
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
      err.code || 'HATCHERY_ERROR',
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
  const companyId = req.params.companyId;
  const rawBranch = extractRawBranchParam(req);
  return resolveAuthorizedBranchReadFilter(req, companyId, rawBranch);
}

async function resolveWriteBranch(req) {
  const companyId = req.params.companyId;
  const rawBranch = extractRawBranchParam(req, { preferBody: true });
  return resolveAuthorizedWritableBranch(req, companyId, rawBranch, {
    required: true,
    actionLabel: 'manage hatchery records for',
  });
}

// --- Lookups ---

export async function getLookups(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveReadScope(req);
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await hatcheryMasterService.getHatcheryLookups(
      companyId,
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Hatchery Configuration (Company + Branch) ---

export async function listConfigs(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await hatcheryMasterService.listHatcheryConfigs(req.params.companyId, readFilter);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getConfig(req, res, next) {
  try {
    const branchDoc = await resolveAuthorizedWritableBranch(
      req,
      req.params.companyId,
      extractRawBranchParam(req),
      { required: true, actionLabel: 'view hatchery configuration for' }
    );
    const data = await hatcheryMasterService.getHatcheryConfig(req.params.companyId, branchDoc);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function upsertConfig(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req);
    const data = await hatcheryMasterService.upsertHatcheryConfig(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Hatchery branch configuration saved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Hatchery Machine Master ---

export async function previewMachineCode(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await hatcheryMasterService.previewMachineCode(req.params.companyId, branchId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listMachines(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await hatcheryMasterService.listMachines(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getMachine(req, res, next) {
  try {
    const doc = await hatcheryMasterService.getMachineById(req.params.companyId, req.params.id);
    assertDocumentBranchAccess(req, doc, 'view hatchery machines for');
    return successResponse(res, { machine: doc });
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createMachine(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req);
    const machine = await hatcheryMasterService.createMachine(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { machine }, 'Hatchery machine created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateMachine(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getMachineById(req.params.companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'update hatchery machines for');
    const machine = await hatcheryMasterService.updateMachine(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, { machine }, 'Hatchery machine updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateMachineStatus(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getMachineById(req.params.companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'update hatchery machine status for');
    const machine = await hatcheryMasterService.updateMachineStatus(
      req.params.companyId,
      req.params.id,
      req.body?.status,
      req.user?._id
    );
    return successResponse(res, { machine }, 'Hatchery machine status updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteMachine(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getMachineById(req.params.companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'delete hatchery machines for');
    const data = await hatcheryMasterService.deleteMachine(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Hatchery machine deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Incubation Settings Master ---

export async function previewIncubationSettingCode(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await hatcheryMasterService.previewIncubationSettingCode(
      req.params.companyId,
      branchId
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listIncubationSettings(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await hatcheryMasterService.listIncubationSettings(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getIncubationSetting(req, res, next) {
  try {
    const doc = await hatcheryMasterService.getIncubationSettingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, doc, 'view incubation settings for');
    return successResponse(res, { setting: doc });
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createIncubationSetting(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req);
    const setting = await hatcheryMasterService.createIncubationSetting(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { setting }, 'Incubation setting created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateIncubationSetting(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getIncubationSettingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update incubation settings for');
    const setting = await hatcheryMasterService.updateIncubationSetting(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, { setting }, 'Incubation setting updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateIncubationSettingStatus(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getIncubationSettingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update incubation setting status for');
    const setting = await hatcheryMasterService.updateIncubationSettingStatus(
      req.params.companyId,
      req.params.id,
      req.body?.status,
      req.user?._id
    );
    return successResponse(res, { setting }, 'Incubation setting status updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteIncubationSetting(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getIncubationSettingById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'delete incubation settings for');
    const data = await hatcheryMasterService.deleteIncubationSetting(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Incubation setting deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Temporary Inventory Masters ---

export async function previewTestInventoryCode(req, res, next) {
  try {
    const rawBranch = extractRawBranchParam(req);
    const readFilter = await resolveReadScope(req);
    const branchId =
      rawBranch && readFilter.branch?._id
        ? readFilter.branch._id
        : readFilter.branchIds?.[0] || null;
    const data = await hatcheryMasterService.previewTestInventoryCode(
      req.params.companyId,
      branchId
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listTestInventoryMasters(req, res, next) {
  try {
    const readFilter = await resolveReadScope(req);
    const data = await hatcheryMasterService.listTestInventoryMasters(
      req.params.companyId,
      req.query,
      readFilter
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getTestInventoryMaster(req, res, next) {
  try {
    const doc = await hatcheryMasterService.getTestInventoryMasterById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, doc, 'view temporary inventory masters for');
    return successResponse(res, { item: doc });
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createTestInventoryMaster(req, res, next) {
  try {
    const branchDoc = await resolveWriteBranch(req);
    const item = await hatcheryMasterService.createTestInventoryMaster(
      req.params.companyId,
      branchDoc,
      req.body,
      req.user?._id
    );
    return successResponse(res, { item }, 'Temporary inventory master created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateTestInventoryMaster(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getTestInventoryMasterById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update temporary inventory masters for');
    const item = await hatcheryMasterService.updateTestInventoryMaster(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, { item }, 'Temporary inventory master updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateTestInventoryMasterStatus(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getTestInventoryMasterById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'update temporary inventory master status for');
    const item = await hatcheryMasterService.updateTestInventoryMasterStatus(
      req.params.companyId,
      req.params.id,
      req.body?.status,
      req.user?._id
    );
    return successResponse(res, { item }, 'Temporary inventory master status updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteTestInventoryMaster(req, res, next) {
  try {
    const existing = await hatcheryMasterService.getTestInventoryMasterById(
      req.params.companyId,
      req.params.id
    );
    assertDocumentBranchAccess(req, existing, 'delete temporary inventory masters for');
    const data = await hatcheryMasterService.deleteTestInventoryMaster(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Temporary inventory master deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

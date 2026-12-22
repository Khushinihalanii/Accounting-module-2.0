import { successResponse, errorResponse } from '../utils/response.js';
import { resolveAssignedCompanyIds, getClientIp } from '../utils/tenantScope.js';
import {
  VillageServiceError,
  previewNextVillageCode,
  getVillageLookups,
  listVillages,
  getVillageById,
  getVillageHistory,
  createVillage,
  updateVillage,
  updateVillageStatus,
  validateVillageImportRows,
  bulkImportVillages,
} from '../services/villageService.js';

function handleVillageError(res, err, next) {
  if (err instanceof VillageServiceError) {
    return errorResponse(res, err.message, err.code, err.statusCode, err.details || null);
  }
  return next(err);
}

export async function getVillageLookupsHandler(req, res, next) {
  try {
    const data = await getVillageLookups({
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'Village lookups fetched successfully');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function getNextVillageCodeHandler(req, res, next) {
  try {
    const nextCode = await previewNextVillageCode();
    return successResponse(res, { nextCode }, 'Next village code preview fetched successfully');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function listVillagesHandler(req, res, next) {
  try {
    const data = await listVillages({
      search: req.query.search || '',
      fpoId: req.query.fpoId || '',
      branchId: req.query.branchId || '',
      state: req.query.state || '',
      district: req.query.district || '',
      tehsil: req.query.tehsil || '',
      status: req.query.status || '',
      page: req.query.page || 1,
      limit: req.query.limit || 20,
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'Villages fetched successfully');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function getVillageByIdHandler(req, res, next) {
  try {
    const village = await getVillageById(req.params.id, {
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { village }, 'Village details fetched successfully');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function getVillageHistoryHandler(req, res, next) {
  try {
    const data = await getVillageHistory(req.params.id, {
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'Village mapping history fetched successfully');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function createVillageHandler(req, res, next) {
  try {
    const village = await createVillage(req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { village }, 'Village created successfully', 201);
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function updateVillageHandler(req, res, next) {
  try {
    const village = await updateVillage(req.params.id, req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { village }, 'Village updated successfully');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function updateVillageStatusHandler(req, res, next) {
  try {
    const village = await updateVillageStatus(req.params.id, req.body?.status, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      remarks: req.body?.remarks || '',
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(
      res,
      { village },
      `Village marked ${village.status === 'active' ? 'Active' : 'Inactive'} successfully`
    );
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function validateImportHandler(req, res, next) {
  try {
    const data = await validateVillageImportRows(req.body?.rows || [], {
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'Village import validation completed');
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

export async function bulkImportHandler(req, res, next) {
  try {
    const data = await bulkImportVillages(req.body?.rows || [], {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'Village bulk import completed', 201);
  } catch (err) {
    return handleVillageError(res, err, next);
  }
}

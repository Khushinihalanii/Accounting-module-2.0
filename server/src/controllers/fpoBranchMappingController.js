import { successResponse, errorResponse } from '../utils/response.js';
import { resolveAssignedCompanyIds, getClientIp } from '../utils/tenantScope.js';
import {
  FpoBranchMappingError,
  getMappingLookups,
  listFpoBranchMappings,
  getFpoBranchMappingById,
  getFpoBranchMappingHistory,
  createFpoBranchMapping,
  updateFpoBranchMapping,
  setPrimaryFpoBranchMapping,
  disableFpoBranchMapping,
} from '../services/fpoBranchMappingService.js';

function handleMappingError(res, err, next) {
  if (err instanceof FpoBranchMappingError) {
    return errorResponse(res, err.message, err.code, err.statusCode, err.details || null);
  }
  return next(err);
}

export async function getLookupsHandler(req, res, next) {
  try {
    const data = await getMappingLookups({
      companyId: req.query.companyId || '',
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'FPO Branch Mapping lookups fetched successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function listMappingsHandler(req, res, next) {
  try {
    const data = await listFpoBranchMappings({
      search: req.query.search || '',
      fpoId: req.query.fpoId || '',
      companyId: req.query.companyId || '',
      branchId: req.query.branchId || '',
      status: req.query.status || '',
      isPrimary: req.query.isPrimary ?? '',
      page: req.query.page || 1,
      limit: req.query.limit || 20,
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'FPO Branch Mappings fetched successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function getHistoryHandler(req, res, next) {
  try {
    const data = await getFpoBranchMappingHistory({
      fpoId: req.query.fpoId || '',
      branchId: req.query.branchId || '',
      page: req.query.page || 1,
      limit: req.query.limit || 50,
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, data, 'FPO Branch Mapping history fetched successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function getMappingByIdHandler(req, res, next) {
  try {
    const mapping = await getFpoBranchMappingById(req.params.id, {
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { mapping }, 'FPO Branch Mapping fetched successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function createMappingHandler(req, res, next) {
  try {
    const mapping = await createFpoBranchMapping(req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { mapping }, 'FPO Branch Mapping created successfully', 201);
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function updateMappingHandler(req, res, next) {
  try {
    const mapping = await updateFpoBranchMapping(req.params.id, req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { mapping }, 'FPO Branch Mapping updated successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function setPrimaryHandler(req, res, next) {
  try {
    const mapping = await setPrimaryFpoBranchMapping(req.params.id, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { mapping }, 'Primary Branch updated successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

export async function disableMappingHandler(req, res, next) {
  try {
    const mapping = await disableFpoBranchMapping(req.params.id, req.body || {}, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
    });
    return successResponse(res, { mapping }, 'FPO Branch Mapping disabled successfully');
  } catch (err) {
    return handleMappingError(res, err, next);
  }
}

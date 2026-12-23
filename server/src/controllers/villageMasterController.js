import { successResponse, errorResponse } from '../utils/response.js';
import { getClientIp } from '../utils/tenantScope.js';
import {
  VillageMasterError,
  previewNextVillageMasterCode,
  getVillageMasterLookups,
  listVillageMasters,
  getVillageMasterById,
  createVillageMaster,
  updateVillageMaster,
  updateVillageMasterStatus,
} from '../services/villageMasterService.js';

function handleError(res, err, next) {
  if (err instanceof VillageMasterError) {
    return errorResponse(res, err.message, err.code, err.statusCode, err.details || null);
  }
  return next(err);
}

export async function getLookupsHandler(_req, res, next) {
  try {
    const data = await getVillageMasterLookups();
    return successResponse(res, data, 'Village Master lookups fetched successfully');
  } catch (err) {
    return handleError(res, err, next);
  }
}

export async function getNextCodeHandler(_req, res, next) {
  try {
    const nextCode = await previewNextVillageMasterCode();
    return successResponse(res, { nextCode }, 'Next village code preview fetched successfully');
  } catch (err) {
    return handleError(res, err, next);
  }
}

export async function listHandler(req, res, next) {
  try {
    const data = await listVillageMasters({
      search: req.query.search || '',
      fpoId: req.query.fpoId || '',
      stateName: req.query.stateName || '',
      district: req.query.district || '',
      status: req.query.status || '',
      page: req.query.page || 1,
      limit: req.query.limit || 15,
    });
    return successResponse(res, data, 'Village Master records fetched successfully');
  } catch (err) {
    return handleError(res, err, next);
  }
}

export async function getByIdHandler(req, res, next) {
  try {
    const village = await getVillageMasterById(req.params.id);
    return successResponse(res, { village }, 'Village details fetched successfully');
  } catch (err) {
    return handleError(res, err, next);
  }
}

export async function createHandler(req, res, next) {
  try {
    const village = await createVillageMaster(req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      companyId: req.headers['x-company-id'] || req.body?.companyId || null,
    });
    return successResponse(res, { village }, 'Village created successfully', 201);
  } catch (err) {
    return handleError(res, err, next);
  }
}

export async function updateHandler(req, res, next) {
  try {
    const village = await updateVillageMaster(req.params.id, req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      companyId: req.headers['x-company-id'] || req.body?.companyId || null,
    });
    return successResponse(res, { village }, 'Village updated successfully');
  } catch (err) {
    return handleError(res, err, next);
  }
}

export async function updateStatusHandler(req, res, next) {
  try {
    const village = await updateVillageMasterStatus(req.params.id, req.body?.status, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      companyId: req.headers['x-company-id'] || req.body?.companyId || null,
    });
    return successResponse(
      res,
      { village },
      `Village marked ${village.status === 'active' ? 'Active' : 'Inactive'} successfully`
    );
  } catch (err) {
    return handleError(res, err, next);
  }
}

import fs from 'node:fs/promises';
import Fpo from '../models/Fpo.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { resolveAssignedCompanyIds, getRequestedCompanyId, getClientIp } from '../utils/tenantScope.js';
import {
  FpoServiceError,
  getRegistrationTypesConfig,
  previewNextFpoCode,
  listFpos,
  getFpoById,
  createFpo,
  updateFpo,
  updateFpoStatus,
} from '../services/fpoService.js';
import {
  FpoLogoUploadError,
  parseMultipartLogoRequest,
  saveFpoLogoBuffer,
  saveFpoLogoFromBase64,
  resolveFpoLogoFilePath,
} from '../services/fpoLogoStorageService.js';

function handleFpoControllerError(res, err, next) {
  if (err instanceof FpoServiceError || err instanceof FpoLogoUploadError) {
    return errorResponse(res, err.message, err.code, err.statusCode, err.details || null);
  }
  return next(err);
}

export async function getFpoConfig(req, res, next) {
  try {
    const config = await getRegistrationTypesConfig();
    return successResponse(res, config, 'FPO configuration fetched successfully');
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function getNextFpoCodeHandler(req, res, next) {
  try {
    const nextCode = await previewNextFpoCode();
    return successResponse(res, { nextCode }, 'Next FPO code preview fetched successfully');
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function uploadFpoLogoHandler(req, res, next) {
  try {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    let metadata;

    if (contentType.includes('multipart/form-data')) {
      const parsed = await parseMultipartLogoRequest(req);
      metadata = await saveFpoLogoBuffer(parsed);
    } else if (req.body && typeof req.body === 'object') {
      const { fileName, mimeType, dataBase64, dataUrl } = req.body;
      metadata = await saveFpoLogoFromBase64({
        fileName: fileName || 'fpo-logo.png',
        mimeType: mimeType || '',
        dataBase64: dataBase64 || dataUrl || '',
      });
    } else {
      throw new FpoLogoUploadError(
        'Upload PNG, JPG, or JPEG logo via multipart form-data or base64 payload.',
        'INVALID_UPLOAD_PAYLOAD',
        400
      );
    }

    return successResponse(res, { logo: metadata }, 'FPO logo uploaded successfully', 201);
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function serveFpoLogoHandler(req, res, next) {
  try {
    const { filename } = req.params;
    const filePath = resolveFpoLogoFilePath(filename);
    if (!filePath) {
      return errorResponse(res, 'Logo not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const ownerFpo = await Fpo.findOne({ 'logo.storageKey': filename }).select('company').lean();
      if (ownerFpo?.company) {
        const assignedIds = resolveAssignedCompanyIds(req.user);
        if (!assignedIds.includes(ownerFpo.company.toString())) {
          return errorResponse(res, 'Cross-company access denied for this logo.', 'FORBIDDEN', 403);
        }
      }
    }

    let fileBuffer;
    try {
      fileBuffer = await fs.readFile(filePath);
    } catch {
      return errorResponse(res, 'Logo not found.', 'NOT_FOUND', 404);
    }

    const lower = filename.toLowerCase();
    const contentType = lower.endsWith('.png') ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.status(200).send(fileBuffer);
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function listFposHandler(req, res, next) {
  try {
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const result = await listFpos({
      search: req.query.search || '',
      status: req.query.status || '',
      page: req.query.page || 1,
      limit: req.query.limit || 20,
      companyId: req.query.companyId || '',
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds,
    });
    return successResponse(res, result, 'FPO Master records fetched successfully');
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function getFpoByIdHandler(req, res, next) {
  try {
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const fpo = await getFpoById(req.params.id, {
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds,
    });
    return successResponse(res, { fpo }, 'FPO profile fetched successfully');
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function createFpoHandler(req, res, next) {
  try {
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const requestedCompanyId = getRequestedCompanyId(req);
    const fpo = await createFpo(req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds,
      requestedCompanyId,
    });
    return successResponse(res, { fpo }, 'FPO profile created successfully', 201);
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function updateFpoHandler(req, res, next) {
  try {
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const fpo = await updateFpo(req.params.id, req.body, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds,
    });
    return successResponse(res, { fpo }, 'FPO profile updated successfully');
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

export async function updateFpoStatusHandler(req, res, next) {
  try {
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const fpo = await updateFpoStatus(req.params.id, req.body?.status, {
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds,
    });
    return successResponse(
      res,
      { fpo },
      `FPO profile marked ${fpo.status === 'active' ? 'Active' : 'Inactive'} successfully`
    );
  } catch (err) {
    return handleFpoControllerError(res, err, next);
  }
}

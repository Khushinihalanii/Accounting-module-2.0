import mongoose from 'mongoose';
import {
  previewNextProfileCode,
  createFinancialProfile as serviceCreateProfile,
  getFinancialProfileById as serviceGetProfileById,
  listFinancialProfiles as serviceListProfiles,
  updateFinancialProfile as serviceUpdateProfile,
  toggleProfileStatus as serviceToggleStatus,
  deleteFinancialProfile as serviceDeleteProfile,
} from '../services/employeeFinancialProfileService.js';
import { successResponse, errorResponse } from '../utils/response.js';

function getCompanyId(req) {
  const candidates = [
    req.params.companyId,
    req.company?._id?.toString(),
    req.headers['x-company-id'],
    req.body?.companyId,
    req.query.companyId,
  ];
  for (const val of candidates) {
    if (val && val !== 'undefined' && val !== 'null') {
      return val.toString();
    }
  }
  return null;
}

export async function getNextCode(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }
    const nextCode = await previewNextProfileCode(companyId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function listFinancialProfiles(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const result = await serviceListProfiles(companyId, req.query);
    return successResponse(res, {
      profiles: result.profiles,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      stats: result.stats,
    });
  } catch (err) {
    next(err);
  }
}

export async function getFinancialProfileById(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const profile = await serviceGetProfileById(companyId, id);
    return successResponse(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function createFinancialProfile(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const profile = await serviceCreateProfile(companyId, req.body, req.user?._id);
    return successResponse(res, profile, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateFinancialProfile(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const profile = await serviceUpdateProfile(companyId, id, req.body, req.user?._id);
    return successResponse(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function toggleProfileStatus(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const profile = await serviceToggleStatus(companyId, id, req.body?.status, req.user?._id);
    return successResponse(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function deleteFinancialProfile(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const result = await serviceDeleteProfile(companyId, id);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

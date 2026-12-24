import * as reportService from '../services/hatcheryReportService.js';
import {
  extractRawBranchParam,
  getCompanyAuthorizedBranchObjectIds,
  resolveAuthorizedBranchReadFilter,
} from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

function handleControllerError(res, err, next) {
  if (err?.statusCode) {
    return errorResponse(
      res,
      err.message,
      err.code || 'HATCHERY_REPORT_ERROR',
      err.statusCode,
      err.details || null
    );
  }
  return next(err);
}

export async function getDashboard(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveAuthorizedBranchReadFilter(
      req,
      companyId,
      extractRawBranchParam(req)
    );
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await reportService.getHatcheryDashboard(
      companyId,
      req.query,
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getReports(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const readFilter = await resolveAuthorizedBranchReadFilter(
      req,
      companyId,
      extractRawBranchParam(req)
    );
    const authorizedBranchIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    const data = await reportService.getHatcheryReports(
      companyId,
      req.query,
      readFilter,
      authorizedBranchIds
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

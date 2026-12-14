import * as outstandingService from '../services/outstandingService.js';
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  getCompanyAuthorizedBranchObjectIds,
} from '../utils/branchAccess.js';
import { successResponse } from '../utils/response.js';

async function buildScopedQuery(req, companyId) {
  const rawBranch = extractRawBranchParam(req);
  const resolved = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch, {
    strictConsolidatedPermission: true,
  });
  const authorizedBranchIds = resolved.canAccessAllBranches
    ? null
    : await getCompanyAuthorizedBranchObjectIds(req, companyId);

  const clean = { ...(req.query || {}) };
  delete clean._authBranchScope;
  delete clean._authReq;
  clean._authBranchScope = { ...resolved, authorizedBranchIds };
  return clean;
}

export async function getOutstandingReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedQuery(req, companyId);
    const data = await outstandingService.getOutstandingReport(companyId, scopedQuery);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getAgeingAnalysis(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedQuery(req, companyId);
    const data = await outstandingService.getAgeingAnalysis(companyId, scopedQuery);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getCreditLimitUtilization(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedQuery(req, companyId);
    const data = await outstandingService.getCreditLimitUtilizationReport(companyId, scopedQuery);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getPartyOutstanding(req, res, next) {
  try {
    const { companyId, partyId } = req.params;
    const scopedQuery = await buildScopedQuery(req, companyId);
    const data = await outstandingService.getPartyOutstanding(companyId, partyId, req.query.asOfDate, scopedQuery);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function checkPartyCreditLimit(req, res, next) {
  try {
    const { companyId, partyId } = req.params;
    const amount = Number(req.query.amount || req.body?.amount || 0);
    const asOfDate = req.query.asOfDate || req.body?.asOfDate;
    const data = await outstandingService.checkCreditLimit(companyId, partyId, amount, asOfDate);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function recordCreditLimitOverride(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await outstandingService.recordCreditLimitOverride(companyId, req.body, req.user._id);
    return successResponse(res, { override: data }, 201);
  } catch (err) {
    next(err);
  }
}

export async function getCreditLimitOverrides(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await outstandingService.getCreditLimitOverrides(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

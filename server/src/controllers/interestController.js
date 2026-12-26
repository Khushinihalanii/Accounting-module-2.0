import * as interestService from '../services/interestService.js';
import { extractRawBranchParam, resolveAuthorizedBranchReadFilter } from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

function resolveBranchScope(req) {
  return resolveAuthorizedBranchReadFilter(req, req.params.companyId, extractRawBranchParam(req));
}

export async function listRules(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await interestService.getInterestRules(companyId, req.query);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getRule(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const rule = await interestService.getInterestRuleById(companyId, id);
    return successResponse(res, { rule });
  } catch (err) {
    next(err);
  }
}

export async function createRule(req, res, next) {
  try {
    const { companyId } = req.params;
    const rule = await interestService.createInterestRule(companyId, req.body, req.user?._id);
    return successResponse(res, { rule }, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateRule(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const rule = await interestService.updateInterestRule(companyId, id, req.body, req.user?._id);
    return successResponse(res, { rule });
  } catch (err) {
    next(err);
  }
}

export async function deleteRule(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const result = await interestService.deleteInterestRule(companyId, id);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function calculateInterest(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await interestService.calculateInterest(companyId, {
      ...req.query,
      _branchScope: await resolveBranchScope(req),
    });
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function postVoucher(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await interestService.postInterestVoucher(
      companyId,
      req.body,
      req.user?._id,
      await resolveBranchScope(req)
    );
    return successResponse(res, result, 201);
  } catch (err) {
    next(err);
  }
}

export async function listPostingsHistory(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await interestService.getInterestPostingsHistory(companyId, {
      ...req.query,
      _branchScope: await resolveBranchScope(req),
    });
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}


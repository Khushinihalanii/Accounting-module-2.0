import {
  getNextBudgetCode as serviceGetNextBudgetCode,
  createBudget as serviceCreateBudget,
  getBudgets as serviceGetBudgets,
  getBudgetById as serviceGetBudgetById,
  updateBudget as serviceUpdateBudget,
  toggleBudgetStatus as serviceToggleBudgetStatus,
  deleteBudget as serviceDeleteBudget,
  getBudgetVsActualReport as serviceGetBudgetVsActualReport,
  checkVoucherBudgetImpact as serviceCheckVoucherBudgetImpact,
} from '../services/budgetService.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { buildScopedReportQuery } from './reportController.js';

export async function getNextCode(req, res, next) {
  try {
    const { companyId } = req.params;
    const nextCode = await serviceGetNextBudgetCode(companyId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function listBudgets(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await serviceGetBudgets(companyId, req.query);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getBudget(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const budget = await serviceGetBudgetById(companyId, id);
    return successResponse(res, { budget });
  } catch (err) {
    next(err);
  }
}

export async function createBudget(req, res, next) {
  try {
    const { companyId } = req.params;
    const budget = await serviceCreateBudget(companyId, req.body, req.user?._id);
    return successResponse(res, { budget }, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateBudget(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const budget = await serviceUpdateBudget(companyId, id, req.body, req.user?._id);
    return successResponse(res, { budget });
  } catch (err) {
    next(err);
  }
}

export async function toggleBudgetStatus(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const budget = await serviceToggleBudgetStatus(companyId, id, req.user?._id);
    return successResponse(res, { budget });
  } catch (err) {
    next(err);
  }
}

export async function deleteBudget(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const result = await serviceDeleteBudget(companyId, id);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getBudgetVsActualReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetBudgetVsActualReport(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function checkVoucherBudget(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await serviceCheckVoucherBudgetImpact(companyId, req.body);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}


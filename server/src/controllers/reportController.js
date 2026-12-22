import { getDayBook as serviceGetDayBook } from '../services/dayBookService.js';
import { getLedgerReport as serviceGetLedgerReport } from '../services/ledgerReportService.js';
import { getTrialBalance as serviceGetTrialBalance } from '../services/trialBalanceService.js';
import { getProfitLoss as serviceGetProfitLoss } from '../services/profitLossService.js';
import { getBalanceSheet as serviceGetBalanceSheet } from '../services/balanceSheetService.js';
import { getBudgetVsActualReport as serviceGetBudgetVsActual } from '../services/budgetService.js';
import { getDashboardSummary as serviceGetDashboardSummary } from '../services/dashboardSummaryService.js';
import { getCashFlowStatement as serviceGetCashFlowStatement } from '../services/cashFlowService.js';
import { getGstSummaryReport as serviceGetGstSummaryReport } from '../services/gstReportService.js';
import { getAgeingReport as serviceGetAgeingReport } from '../services/ageingReportService.js';
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  getCompanyAuthorizedBranchObjectIds,
} from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * Validates and builds the server-verified report branch authorization scope
 * before executing any financial statement or analytical report query.
 */
export async function buildScopedReportQuery(req, companyId) {
  const rawBranchParam = extractRawBranchParam(req);
  const resolved = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranchParam, {
    strictConsolidatedPermission: true,
  });
  const authorizedBranchIds = resolved.canAccessAllBranches
    ? null
    : await getCompanyAuthorizedBranchObjectIds(req, companyId);

  // Strip any client-supplied internal fields before attaching trusted server auth scope
  const cleanQuery = { ...(req.query || {}) };
  delete cleanQuery._authBranchScope;
  delete cleanQuery._authReq;

  cleanQuery._authBranchScope = {
    ...resolved,
    authorizedBranchIds,
  };
  return cleanQuery;
}

export async function getDayBookReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetDayBook(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getLedgerReport(req, res, next) {
  try {
    const { companyId, ledgerId } = req.params;
    const effectiveLedgerId = ledgerId || req.query.ledgerId;

    if (!effectiveLedgerId) {
      return errorResponse(res, 'Ledger ID is required for the ledger report.', 'VALIDATION_ERROR', 400);
    }

    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetLedgerReport(companyId, effectiveLedgerId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getTrialBalanceReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetTrialBalance(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getProfitLossReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetProfitLoss(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getBalanceSheetReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetBalanceSheet(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getBudgetVsActualReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetBudgetVsActual(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getDashboardSummaryReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const summaryData = await serviceGetDashboardSummary(companyId, scopedQuery);
    return successResponse(res, summaryData);
  } catch (err) {
    next(err);
  }
}

export async function getCashFlowReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetCashFlowStatement(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getGstReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetGstSummaryReport(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getAgeingReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const scopedQuery = await buildScopedReportQuery(req, companyId);
    const reportData = await serviceGetAgeingReport(companyId, scopedQuery);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

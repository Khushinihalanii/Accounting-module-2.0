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
import { successResponse, errorResponse } from '../utils/response.js';

export async function getDayBookReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetDayBook(companyId, req.query);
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

    const reportData = await serviceGetLedgerReport(companyId, effectiveLedgerId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getTrialBalanceReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetTrialBalance(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getProfitLossReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetProfitLoss(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getBalanceSheetReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetBalanceSheet(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getBudgetVsActualReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetBudgetVsActual(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getDashboardSummaryReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const summaryData = await serviceGetDashboardSummary(companyId, req.query);
    return successResponse(res, summaryData);
  } catch (err) {
    next(err);
  }
}

export async function getCashFlowReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetCashFlowStatement(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getGstReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetGstSummaryReport(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}

export async function getAgeingReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const reportData = await serviceGetAgeingReport(companyId, req.query);
    return successResponse(res, reportData);
  } catch (err) {
    next(err);
  }
}


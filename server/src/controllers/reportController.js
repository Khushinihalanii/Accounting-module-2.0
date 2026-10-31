import { getDayBook as serviceGetDayBook } from '../services/dayBookService.js';
import { getLedgerReport as serviceGetLedgerReport } from '../services/ledgerReportService.js';
import { getTrialBalance as serviceGetTrialBalance } from '../services/trialBalanceService.js';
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

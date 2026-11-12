import * as bankingService from '../services/bankingService.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function getBankAccounts(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getBankAccounts(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function createBankAccount(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.createBankAccount(companyId, req.body, req.user?._id);
    return successResponse(res, { ledger: data }, 'Bank account ledger created successfully', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateBankAccount(req, res, next) {
  try {
    const { companyId, ledgerId } = req.params;
    const data = await bankingService.updateBankAccount(companyId, ledgerId, req.body, req.user?._id);
    return successResponse(res, { ledger: data }, 'Bank account ledger updated successfully');
  } catch (err) {
    next(err);
  }
}

export async function getBankReconciliation(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getBankReconciliation(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function reconcileTransactions(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.reconcileTransactions(companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Transactions reconciled successfully');
  } catch (err) {
    next(err);
  }
}

export async function unmatchTransaction(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.unmatchTransaction(companyId, req.body, req.user?._id);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function parseStatementPreview(req, res, next) {
  try {
    const { csvContent } = req.body;
    if (!csvContent || typeof csvContent !== 'string') {
      return errorResponse(res, 'CSV content string is required for preview.', 'VALIDATION_ERROR', 400);
    }
    const { headers, rows } = bankingService.parseCsvRows(csvContent);
    return successResponse(res, {
      headers,
      sampleRows: rows.slice(0, 10),
      totalDetectedRows: rows.length,
    });
  } catch (err) {
    next(err);
  }
}

export async function validateStatementRows(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.validateStatementRows(companyId, req.body);
    return successResponse(res, data, 'Statement rows validated successfully');
  } catch (err) {
    next(err);
  }
}

export async function importBankStatement(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.importBankStatement(companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Bank statement imported successfully', 201);
  } catch (err) {
    next(err);
  }
}

export async function autoMatchBankStatement(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.autoMatchBankStatement(companyId, req.body, req.user?._id);
    return successResponse(res, data, `Auto-matched ${data.matchedCount} transactions`);
  } catch (err) {
    next(err);
  }
}

export async function getBankStatements(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getBankStatements(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getBankStatementEntries(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getBankStatementEntries(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getCandidateVouchers(req, res, next) {
  try {
    const { companyId, entryId } = req.params;
    const data = await bankingService.getCandidateVouchersForMatching(companyId, entryId);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function manualMatchStatementEntry(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.manualMatchStatementEntry(companyId, req.body, req.user?._id);
    return successResponse(res, data, data.message);
  } catch (err) {
    next(err);
  }
}

export async function unmatchStatementEntry(req, res, next) {
  try {
    const { companyId, entryId } = req.params;
    const data = await bankingService.unmatchStatementEntry(companyId, entryId, req.body, req.user?._id);
    return successResponse(res, data, data.message);
  } catch (err) {
    next(err);
  }
}

export async function deleteBankStatement(req, res, next) {
  try {
    const { companyId, statementId } = req.params;
    const data = await bankingService.deleteBankStatement(companyId, statementId, req.user?._id);
    return successResponse(res, data, data.message);
  } catch (err) {
    next(err);
  }
}

export async function getBrsReport(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getBrsReport(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getBankBook(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getCashOrBankBook(companyId, 'bank', req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getCashBook(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getCashOrBankBook(companyId, 'cash', req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function getBankingAuditTrail(req, res, next) {
  try {
    const { companyId } = req.params;
    const data = await bankingService.getBankingAuditTrail(companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}


import { successResponse, errorResponse } from '../utils/response.js';
import {
  validateAndPreviewImport,
  executeBatchImport,
} from '../services/clientDataImportService.js';

function resolveCompanyId(req) {
  return (
    req.params.companyId ||
    req.body.companyId ||
    req.query.companyId ||
    req.headers['x-company-id'] ||
    null
  );
}

/**
 * POST /api/companies/:companyId/client-data-imports/preview
 * Validate and preview import rows
 */
export async function preview(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const { importType, rows, options } = req.body;
    if (!importType) {
      return errorResponse(res, 'Import type (customers, vendors, opening_balances) is required.', 'VALIDATION_ERROR', 400);
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return errorResponse(res, 'At least one data row is required for import preview.', 'VALIDATION_ERROR', 400);
    }

    const previewResult = await validateAndPreviewImport({
      companyId,
      importType,
      rows,
      options: options || {},
    });

    return successResponse(res, previewResult, 'Import preview generated successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/client-data-imports/execute
 * Execute batch import into database
 */
export async function execute(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const { importType, validatedRows, options } = req.body;
    if (!importType) {
      return errorResponse(res, 'Import type is required.', 'VALIDATION_ERROR', 400);
    }
    if (!Array.isArray(validatedRows) || validatedRows.length === 0) {
      return errorResponse(res, 'Validated rows array is required to execute import.', 'VALIDATION_ERROR', 400);
    }

    const result = await executeBatchImport({
      companyId,
      importType,
      validatedRows,
      options: options || {},
      userId: req.user?._id,
    });

    return successResponse(res, result, 'Batch import executed successfully');
  } catch (err) {
    next(err);
  }
}

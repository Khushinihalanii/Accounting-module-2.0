import {
  getNextReceivableInvoiceNumber,
  createReceivableInvoice,
  updateReceivableInvoice,
  postReceivableInvoice,
  cancelReceivableInvoice,
  deleteReceivableInvoice,
  listReceivableInvoices,
  getReceivableInvoiceById,
} from '../services/receivableInvoiceService.js';
import { successResponse, errorResponse } from '../utils/response.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.headers['x-company-id'] || req.body?.companyId || req.query?.companyId;
}

export async function getNextNumber(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const { branch, date } = req.query;
    const data = await getNextReceivableInvoiceNumber(companyId, branch || null, date || new Date());
    return successResponse(res, data, 'Next invoice number generated');
  } catch (err) {
    next(err);
  }
}

export async function list(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await listReceivableInvoices(companyId, req.query);
    return successResponse(res, result, 'Receivable invoices retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function getById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const doc = await getReceivableInvoiceById(companyId, req.params.id);
    return successResponse(res, { invoice: doc }, 'Receivable invoice retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const invoice = await createReceivableInvoice(companyId, req.body, req.user?._id || null);
    const statusCode = invoice.status === 'posted' ? 201 : 201;
    return successResponse(
      res,
      { invoice },
      invoice.status === 'draft' ? 'Invoice saved as draft' : 'Receivable invoice posted successfully',
      statusCode
    );
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const invoice = await updateReceivableInvoice(companyId, req.params.id, req.body, req.user?._id || null);
    return successResponse(res, { invoice }, 'Receivable invoice updated successfully');
  } catch (err) {
    next(err);
  }
}

export async function postInvoice(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const invoice = await postReceivableInvoice(companyId, req.params.id, req.user?._id || null, req.body || {});
    return successResponse(res, { invoice }, 'Receivable invoice posted successfully');
  } catch (err) {
    next(err);
  }
}

export async function cancel(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const reason = req.body?.reason || req.body?.cancellationReason || '';
    const invoice = await cancelReceivableInvoice(companyId, req.params.id, reason, req.user?._id || null);
    return successResponse(res, { invoice }, 'Receivable invoice cancelled successfully');
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await deleteReceivableInvoice(companyId, req.params.id, Boolean(req.isSuperAdmin));
    return successResponse(res, result, 'Receivable invoice deleted successfully');
  } catch (err) {
    next(err);
  }
}

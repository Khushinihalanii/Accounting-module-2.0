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
import { generateReceivableInvoicePdf } from '../services/invoicePdfService.js';
import { successResponse, errorResponse } from '../utils/response.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.headers['x-company-id'] || req.body?.companyId || req.query?.companyId;
}

function assertInvoiceBranchAccess(req, doc) {
  if (!doc) return;
  const canAccessAll =
    Boolean(req.isSuperAdmin) ||
    req.user?.allBranchesAccess === true ||
    (req.user?.allBranchesAccess !== false &&
      ((req.userPermissions || []).includes('branches.manage') ||
        (req.userPermissions || []).includes('companies.manage')));
  if (canAccessAll) return;

  const docBranchId = (doc.branch?._id || doc.branch || '').toString();
  if (!docBranchId) return;
  const assigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
  if (!assigned.includes(docBranchId)) {
    const err = new Error('Access denied. You do not have permission to access invoices for this branch.');
    err.code = 'FORBIDDEN';
    err.statusCode = 403;
    throw err;
  }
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
    const result = await listReceivableInvoices(companyId, req.query, {
      branchId: req.branchId || null,
      isConsolidated: req.isConsolidated !== false,
    });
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
    assertInvoiceBranchAccess(req, doc);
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

export async function downloadPdf(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const doc = await getReceivableInvoiceById(companyId, req.params.id);
    assertInvoiceBranchAccess(req, doc);
    const pdfBuffer = await generateReceivableInvoicePdf(companyId, req.params.id);

    const disposition = String(req.query.disposition || 'attachment').toLowerCase() === 'inline' ? 'inline' : 'attachment';
    const safeInvoiceNo = String(doc.invoiceNumber || req.params.id).replace(/[^A-Za-z0-9_-]/g, '_');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="Invoice_${safeInvoiceNo}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

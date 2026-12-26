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
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
  validateAndAuthorizeBranch,
  assertDocumentBranchAccess,
  hasEffectivePermission,
} from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.headers['x-company-id'] || req.body?.companyId || req.query?.companyId;
}

/** The override right comes from the signed-in user's role, never from the request body. */
function withCreditOverrideRight(req, payload) {
  return { ...payload, canOverrideCreditLimit: Boolean(hasEffectivePermission(req, 'credit_limits.override')) };
}

export async function getNextNumber(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const { branch, branchId, date } = req.query;
    const rawBranch = branchId || branch || req.headers['x-branch-id'] || '';
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch);
    const effectiveBranch =
      branchScope.mode === 'specific' ? branchScope.branch._id.toString() : null;
    const data = await getNextReceivableInvoiceNumber(companyId, effectiveBranch, date || new Date());
    return successResponse(res, data, 'Next invoice number generated');
  } catch (err) {
    next(err);
  }
}

export async function list(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const rawBranch =
      req.branchId || extractRawBranchParam(req) || (req.isConsolidated ? 'consolidated' : '');
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch, {
      strictConsolidatedPermission: true,
    });
    const result = await listReceivableInvoices(companyId, req.query, {
      branchId: branchScope.mode === 'specific' ? branchScope.branch._id.toString() : null,
      isConsolidated: branchScope.canAccessAllBranches && !branchScope.isFiltered,
      branchScope,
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
    assertDocumentBranchAccess(req, doc, 'view invoices for');
    return successResponse(res, { invoice: doc }, 'Receivable invoice retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const rawBranch =
      req.branchId || req.body?.branchId || req.body?.branch || req.headers['x-branch-id'] || '';
    const verifiedBranch = await resolveAuthorizedWritableBranch(req, companyId, rawBranch, {
      required: false,
      actionLabel: 'create invoices for',
    });
    const payload = {
      ...(req.body || {}),
      branch: verifiedBranch ? verifiedBranch._id.toString() : req.body?.branch || null,
    };
    const invoice = await createReceivableInvoice(companyId, withCreditOverrideRight(req, payload), req.user?._id || null);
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
    const existing = await getReceivableInvoiceById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'update invoices for');
    if (req.body?.branch !== undefined && req.body.branch) {
      await validateAndAuthorizeBranch(req, companyId, req.body.branch, {
        requireActive: true,
        actionLabel: 'assign invoices to',
      });
    }
    const invoice = await updateReceivableInvoice(
      companyId,
      req.params.id,
      withCreditOverrideRight(req, req.body),
      req.user?._id || null
    );
    return successResponse(res, { invoice }, 'Receivable invoice updated successfully');
  } catch (err) {
    next(err);
  }
}

export async function postInvoice(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const existing = await getReceivableInvoiceById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'post invoices for');
    const invoice = await postReceivableInvoice(
      companyId,
      req.params.id,
      req.user?._id || null,
      withCreditOverrideRight(req, req.body)
    );
    return successResponse(res, { invoice }, 'Receivable invoice posted successfully');
  } catch (err) {
    next(err);
  }
}

export async function cancel(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const existing = await getReceivableInvoiceById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'cancel invoices for');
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
    const existing = await getReceivableInvoiceById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'delete invoices for');
    const result = await deleteReceivableInvoice(companyId, req.params.id, Boolean(req.isSuperAdmin), req.user?._id || null);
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
    assertDocumentBranchAccess(req, doc, 'download invoice PDFs for');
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

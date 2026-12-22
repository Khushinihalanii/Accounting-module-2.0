import {
  getNextVendorBillNumber,
  previewVendorBillTds,
  createVendorBill,
  updateVendorBill,
  postVendorBill,
  cancelVendorBill,
  deleteVendorBill,
  listVendorBills,
  getVendorBillById,
} from '../services/vendorBillService.js';
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
  validateAndAuthorizeBranch,
  assertDocumentBranchAccess,
} from '../utils/branchAccess.js';
import { successResponse, errorResponse } from '../utils/response.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.headers['x-company-id'] || req.body?.companyId || req.query?.companyId;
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
    const data = await getNextVendorBillNumber(companyId, effectiveBranch, date || new Date());
    return successResponse(res, data, 'Next vendor bill number generated');
  } catch (err) {
    next(err);
  }
}

export async function previewTds(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const data = await previewVendorBillTds(companyId, req.body || {});
    return successResponse(res, data, 'Vendor bill TDS preview calculated');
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
    const scopedQuery = { ...(req.query || {}), _branchScope: branchScope };
    const result = await listVendorBills(companyId, scopedQuery);
    return successResponse(res, result, 'Vendor bills retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function getById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const doc = await getVendorBillById(companyId, req.params.id);
    assertDocumentBranchAccess(req, doc, 'view vendor bills for');
    return successResponse(res, { bill: doc }, 'Vendor bill retrieved successfully');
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
      actionLabel: 'create vendor bills for',
    });
    const payload = {
      ...(req.body || {}),
      branch: verifiedBranch ? verifiedBranch._id.toString() : req.body?.branch || null,
    };
    const bill = await createVendorBill(companyId, payload, req.user?._id || null);
    return successResponse(
      res,
      { bill },
      bill.status === 'draft' ? 'Vendor bill saved as draft' : 'Vendor bill posted successfully',
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const existing = await getVendorBillById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'update vendor bills for');
    if (req.body?.branch !== undefined && req.body.branch) {
      await validateAndAuthorizeBranch(req, companyId, req.body.branch, {
        requireActive: true,
        actionLabel: 'assign vendor bills to',
      });
    }
    const bill = await updateVendorBill(companyId, req.params.id, req.body, req.user?._id || null);
    return successResponse(res, { bill }, 'Vendor bill updated successfully');
  } catch (err) {
    next(err);
  }
}

export async function postBill(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const existing = await getVendorBillById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'post vendor bills for');
    const bill = await postVendorBill(companyId, req.params.id, req.user?._id || null);
    return successResponse(res, { bill }, 'Vendor bill posted successfully');
  } catch (err) {
    next(err);
  }
}

export async function cancel(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const existing = await getVendorBillById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'cancel vendor bills for');
    const reason = req.body?.reason || req.body?.cancellationReason || '';
    const bill = await cancelVendorBill(companyId, req.params.id, reason, req.user?._id || null);
    return successResponse(res, { bill }, 'Vendor bill cancelled successfully');
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const existing = await getVendorBillById(companyId, req.params.id);
    assertDocumentBranchAccess(req, existing, 'delete vendor bills for');
    const result = await deleteVendorBill(companyId, req.params.id, Boolean(req.isSuperAdmin), req.user?._id || null);
    return successResponse(res, result, 'Vendor bill deleted successfully');
  } catch (err) {
    next(err);
  }
}

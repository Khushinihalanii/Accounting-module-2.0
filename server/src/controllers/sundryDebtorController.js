import { successResponse, errorResponse } from '../utils/response.js';
import {
  getNextSundryDebtorAccountCode,
  getSundryDebtorOptions,
  getActiveSundryDebtorDropdown,
  lookupSundryDebtorIFSC,
  createSundryDebtor,
  getSundryDebtorById,
  listSundryDebtors,
  updateSundryDebtor,
  toggleSundryDebtorStatus,
} from '../services/sundryDebtorService.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.body?.companyId || req.query?.companyId || req.headers['x-company-id'] || null;
}

function handleErr(res, err, next) {
  if (
    err?.code === 'VALIDATION_ERROR' ||
    err?.code === 'DUPLICATE_SUNDRY_DEBTOR' ||
    err?.code === 'INVALID_ID' ||
    err?.code === 'NOT_FOUND' ||
    err?.code === 'INVALID_IFSC' ||
    err?.code === 'IFSC_NOT_FOUND' ||
    err?.code === 'IFSC_LOOKUP_UNAVAILABLE'
  ) {
    return errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null);
  }
  return next(err);
}

export async function getNextCodeHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const nextAccountCode = await getNextSundryDebtorAccountCode(companyId);
    return successResponse(res, { nextAccountCode });
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function getOptionsHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    return successResponse(res, await getSundryDebtorOptions(companyId));
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function getDropdownHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const sundryDebtors = await getActiveSundryDebtorDropdown(companyId, req.query.search || '');
    return successResponse(res, { sundryDebtors });
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function lookupIfscHandler(req, res, next) {
  try {
    return successResponse(res, await lookupSundryDebtorIFSC(req.params.ifscCode), 'IFSC lookup successful.');
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function listHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    return successResponse(res, await listSundryDebtors(companyId, req.query));
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function getByIdHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    return successResponse(res, await getSundryDebtorById(companyId, req.params.id));
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function createHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const created = await createSundryDebtor(companyId, req.body, req.user?._id);
    return successResponse(res, created, 'Sundry Debtor Profile created successfully.', 201);
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function updateHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const updated = await updateSundryDebtor(companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, updated, 'Sundry Debtor Profile updated successfully.');
  } catch (err) {
    return handleErr(res, err, next);
  }
}

export async function toggleStatusHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const updated = await toggleSundryDebtorStatus(companyId, req.params.id, req.user?._id);
    return successResponse(res, updated, `Sundry Debtor marked ${updated.status}.`);
  } catch (err) {
    return handleErr(res, err, next);
  }
}

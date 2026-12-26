import {
  listInventoryVouchers,
  getInventoryVoucherById,
  createInventoryVoucher,
  postInventoryVoucher,
  cancelInventoryVoucher,
  getNextInventoryVoucherNumber,
} from '../services/inventoryVoucherService.js';
import InventoryVoucher from '../models/InventoryVoucher.js';
import {
  assertDocumentBranchAccess,
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
} from '../utils/branchAccess.js';
import { successResponse } from '../utils/response.js';

async function authorizeVoucherBranch(req, actionLabel) {
  const { companyId, id } = req.params;
  const voucher = await InventoryVoucher.findOne({ _id: id, company: companyId }).select('branch').lean();
  if (voucher) assertDocumentBranchAccess(req, voucher, actionLabel);
}

export async function getNextNumber(req, res, next) {
  try {
    const { companyId } = req.params;
    const { voucherType, date } = req.query;
    if (!voucherType) {
      return res.status(400).json({ success: false, error: { message: 'voucherType is required' } });
    }
    const result = await getNextInventoryVoucherNumber(companyId, voucherType, date ? new Date(date) : new Date());
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function listVouchers(req, res, next) {
  try {
    const { companyId } = req.params;
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, extractRawBranchParam(req));
    const result = await listInventoryVouchers(companyId, { ...req.query, _branchScope: branchScope });
    return successResponse(res, result.vouchers || [], 200, {
      total: result.total || 0,
      page: result.page || 1,
      limit: result.limit || 25,
      totalPages: result.totalPages || 0,
      stats: result.stats || {},
    });
  } catch (err) {
    next(err);
  }
}

export async function getVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    await authorizeVoucherBranch(req, 'view stock vouchers for');
    const voucher = await getInventoryVoucherById(companyId, id);
    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

export async function createVoucher(req, res, next) {
  try {
    const { companyId } = req.params;
    const branch = await resolveAuthorizedWritableBranch(req, companyId, extractRawBranchParam(req, { preferBody: true }), {
      required: false,
      actionLabel: 'create stock vouchers for',
    });
    const voucher = await createInventoryVoucher(companyId, { ...req.body, branch: branch?._id || null }, req.user?._id);
    return successResponse(res, { voucher }, 201);
  } catch (err) {
    next(err);
  }
}

export async function postVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    await authorizeVoucherBranch(req, 'post stock vouchers for');
    const voucher = await postInventoryVoucher(companyId, id, req.user?._id);
    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

export async function cancelVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const { reason } = req.body || {};
    await authorizeVoucherBranch(req, 'cancel stock vouchers for');
    const voucher = await cancelInventoryVoucher(companyId, id, reason, req.user?._id);
    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

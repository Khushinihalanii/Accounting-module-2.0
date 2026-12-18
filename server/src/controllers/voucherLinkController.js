import Voucher from '../models/Voucher.js';
import InventoryVoucher from '../models/InventoryVoucher.js';
import VoucherLink from '../models/VoucherLink.js';
import {
  getLinkRegister,
  getUnlinkedCandidates,
  manualLinkVouchers,
  unlinkVouchers,
} from '../services/voucherLinkService.js';
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  assertDocumentBranchAccess,
} from '../utils/branchAccess.js';
import { successResponse } from '../utils/response.js';

export async function getRegister(req, res, next) {
  try {
    const { companyId } = req.params;
    const rawBranch = extractRawBranchParam(req);
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch, {
      strictConsolidatedPermission: true,
    });
    const scopedQuery = { ...(req.query || {}), _branchScope: branchScope };
    const result = await getLinkRegister(companyId, scopedQuery);
    return successResponse(res, result.links || [], 200, {
      total: result.total || 0,
      page: result.page || 1,
      limit: result.limit || 25,
      totalPages: result.totalPages || 0,
      stats: result.summary || {},
    });
  } catch (err) {
    next(err);
  }
}

export async function getCandidates(req, res, next) {
  try {
    const { companyId } = req.params;
    const { accountingVoucherId, inventoryVoucherId } = req.query;
    if (accountingVoucherId) {
      const acc = await Voucher.findOne({ _id: accountingVoucherId, company: companyId }).select('branch').lean();
      if (acc) assertDocumentBranchAccess(req, acc, 'view candidates for');
    }
    if (inventoryVoucherId) {
      const inv = await InventoryVoucher.findOne({ _id: inventoryVoucherId, company: companyId }).select('branch sourceBranch').lean();
      if (inv) assertDocumentBranchAccess(req, inv.sourceBranch || inv.branch, 'view candidates for');
    }
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, '');
    const result = await getUnlinkedCandidates(companyId, {
      accountingVoucherId,
      inventoryVoucherId,
      branchScope,
    });
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function manualLink(req, res, next) {
  try {
    const { companyId } = req.params;
    const { accountingVoucherId, inventoryVoucherId } = req.body;
    const [acc, inv] = await Promise.all([
      accountingVoucherId
        ? Voucher.findOne({ _id: accountingVoucherId, company: companyId }).select('branch').lean()
        : null,
      inventoryVoucherId
        ? InventoryVoucher.findOne({ _id: inventoryVoucherId, company: companyId }).select('branch sourceBranch').lean()
        : null,
    ]);
    if (acc) assertDocumentBranchAccess(req, acc, 'link vouchers for');
    if (inv) assertDocumentBranchAccess(req, inv.sourceBranch || inv.branch, 'link vouchers for');

    const link = await manualLinkVouchers(companyId, { accountingVoucherId, inventoryVoucherId }, req.user?._id);
    return successResponse(res, { link }, 201);
  } catch (err) {
    next(err);
  }
}

export async function unlink(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const linkDoc = await VoucherLink.findOne({ _id: id, company: companyId }).select('branch').lean();
    if (linkDoc) {
      assertDocumentBranchAccess(req, linkDoc, 'unlink vouchers for');
    }
    const { reason } = req.body || {};
    const link = await unlinkVouchers(companyId, id, { reason }, req.user?._id);
    return successResponse(res, { link });
  } catch (err) {
    next(err);
  }
}

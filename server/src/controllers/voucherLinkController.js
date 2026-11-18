import {
  getLinkRegister,
  getUnlinkedCandidates,
  manualLinkVouchers,
  unlinkVouchers,
} from '../services/voucherLinkService.js';
import { successResponse } from '../utils/response.js';

export async function getRegister(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await getLinkRegister(companyId, req.query);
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
    const result = await getUnlinkedCandidates(companyId, { accountingVoucherId, inventoryVoucherId });
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function manualLink(req, res, next) {
  try {
    const { companyId } = req.params;
    const { accountingVoucherId, inventoryVoucherId } = req.body;
    const link = await manualLinkVouchers(companyId, { accountingVoucherId, inventoryVoucherId }, req.user?._id);
    return successResponse(res, { link }, 201);
  } catch (err) {
    next(err);
  }
}

export async function unlink(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const { reason } = req.body || {};
    const link = await unlinkVouchers(companyId, id, { reason }, req.user?._id);
    return successResponse(res, { link });
  } catch (err) {
    next(err);
  }
}

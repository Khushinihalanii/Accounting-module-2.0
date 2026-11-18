import {
  getBranchNumberingList,
  configureBranchNumbering,
} from '../services/branchVoucherNumberingService.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function listBranchNumbering(req, res, next) {
  try {
    const { companyId, branchId } = req.params;
    const effectiveBranchId = branchId || req.query.branchId || req.branchId;

    if (!effectiveBranchId) {
      return errorResponse(res, 'Branch ID is required.', 'VALIDATION_ERROR', 400);
    }

    const data = await getBranchNumberingList(companyId, effectiveBranchId);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function upsertBranchNumbering(req, res, next) {
  try {
    const { companyId, branchId, voucherTypeId } = req.params;
    const effectiveBranchId = branchId || req.body.branchId || req.branchId;
    const effectiveVoucherTypeId = voucherTypeId || req.body.voucherTypeId;

    if (!effectiveBranchId || !effectiveVoucherTypeId) {
      return errorResponse(
        res,
        'Branch ID and Voucher Type ID are required to configure numbering.',
        'VALIDATION_ERROR',
        400
      );
    }

    const series = await configureBranchNumbering(
      companyId,
      effectiveBranchId,
      effectiveVoucherTypeId,
      req.body,
      req.user?._id
    );

    return successResponse(res, { series }, 'Branch voucher numbering series updated successfully.');
  } catch (err) {
    next(err);
  }
}

import { consumeStockFEFO } from '../services/stockConsumptionService.js';
import { extractRawBranchParam, resolveAuthorizedWritableBranch } from '../utils/branchAccess.js';
import { successResponse } from '../utils/response.js';

export async function consumeStock(req, res, next) {
  try {
    const { companyId } = req.params;
    const rawBranch = req.body?.branchId ?? extractRawBranchParam(req, { preferBody: true });
    const branch = await resolveAuthorizedWritableBranch(req, companyId, rawBranch, {
      required: false,
      actionLabel: 'consume stock for',
    });

    const result = await consumeStockFEFO(
      companyId,
      {
        ...(req.body || {}),
        branchId: branch?._id || null,
      },
      req.user?._id || null
    );

    return successResponse(res, result, result.duplicate ? 200 : 201);
  } catch (err) {
    return next(err);
  }
}

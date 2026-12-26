import { successResponse, errorResponse } from '../utils/response.js';
import Voucher from '../models/Voucher.js';
import ManualBillAllocation from '../models/ManualBillAllocation.js';
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  assertDocumentBranchAccess,
} from '../utils/branchAccess.js';
import {
  getPartyBillsAndAdvances,
  toggleBillPaymentHold,
  executeManualBillAllocation,
  revertManualBillAllocation,
  getPartyAllocationHistory,
  previewNextManualAllocationNumber,
} from '../services/billAllocationService.js';

function resolveCompanyId(req) {
  return (
    req.params.companyId ||
    req.body.companyId ||
    req.query.companyId ||
    req.headers['x-company-id'] ||
    null
  );
}

/**
 * Preview next unique auto-generated Allocation Document Number
 */
export async function getNextDocumentNumber(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const data = await previewNextManualAllocationNumber(companyId);
    return successResponse(res, data);
  } catch (error) {
    next(error);
  }
}

/**
 * Fetch eligible open bills and unadjusted advances for a party ledger
 */
export async function getPartyBills(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { partyId } = req.params;
    if (!companyId || !partyId) {
      return errorResponse(res, 'Company ID and Party ID are required.', 'VALIDATION_ERROR', 400);
    }
    const rawBranch = extractRawBranchParam(req);
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch, {
      strictConsolidatedPermission: true,
    });
    const data = await getPartyBillsAndAdvances(companyId, partyId, req.query.asOfDate, branchScope);
    return successResponse(res, data);
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle Payment Hold on a specific bill/voucher
 */
export async function toggleHold(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { voucherId } = req.params;
    const { isHold, reason } = req.body;

    if (!companyId || !voucherId) {
      return errorResponse(res, 'Company ID and Voucher ID are required.', 'VALIDATION_ERROR', 400);
    }

    const voucherDoc = await Voucher.findOne({ _id: voucherId, company: companyId }).select('branch').lean();
    if (voucherDoc) {
      assertDocumentBranchAccess(req, voucherDoc, 'modify payment hold for');
    }

    const result = await toggleBillPaymentHold({
      companyId,
      voucherId,
      isHold,
      reason,
      userId: req.user?._id,
    });

    return successResponse(
      res,
      result,
      result.isPaymentHold
        ? `Bill marked on Payment Hold: ${result.holdReason}`
        : 'Payment Hold removed successfully.'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Execute manual multi-bill allocation
 */
export async function allocateBills(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const {
      partyId,
      documentNumber,
      allocationDate,
      billType,
      partyType,
      sourceBill,
      allocations,
      advanceAdjustments,
      remarks,
    } = req.body;

    if (!companyId || !partyId) {
      return errorResponse(res, 'Company ID and Party ID are required.', 'VALIDATION_ERROR', 400);
    }

    // Validate user has branch access to every bill & advance voucher referenced in the allocation
    const referencedVoucherIds = [
      sourceBill?.voucherId,
      ...(Array.isArray(allocations) ? allocations.map((a) => a.billVoucher) : []),
      ...(Array.isArray(advanceAdjustments) ? advanceAdjustments.map((a) => a.advanceVoucher) : []),
    ].filter((id) => id && /^[a-fA-F0-9]{24}$/.test(String(id)));

    if (referencedVoucherIds.length > 0) {
      const refVouchers = await Voucher.find({ _id: { $in: referencedVoucherIds }, company: companyId })
        .select('branch')
        .lean();
      for (const rv of refVouchers) {
        assertDocumentBranchAccess(req, rv, 'allocate bills for');
      }
    }

    const result = await executeManualBillAllocation({
      companyId,
      partyId,
      documentNumber,
      allocationDate,
      billType,
      partyType,
      sourceBill,
      allocations,
      advanceAdjustments,
      remarks,
      userId: req.user?._id,
      authorizeVoucher: (voucher) => assertDocumentBranchAccess(req, voucher, 'allocate bills for'),
    });

    return successResponse(res, result, 'Manual bill allocation processed successfully.', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * Revert a previous manual bill allocation batch
 */
export async function revertAllocation(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    const { reason } = req.body;

    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and Allocation ID are required.', 'VALIDATION_ERROR', 400);
    }

    const allocDoc = await ManualBillAllocation.findOne({ _id: id, company: companyId }).lean();
    if (allocDoc) {
      const refIds = [
        ...(allocDoc.allocations || []).map((a) => a.billVoucher),
        ...(allocDoc.advanceAdjustments || []).map((a) => a.advanceVoucher),
      ].filter(Boolean);
      if (refIds.length > 0) {
        const refVouchers = await Voucher.find({ _id: { $in: refIds }, company: companyId })
          .select('branch')
          .lean();
        for (const rv of refVouchers) {
          assertDocumentBranchAccess(req, rv, 'revert allocations for');
        }
      }
    }

    const result = await revertManualBillAllocation({
      companyId,
      allocationId: id,
      reason,
      userId: req.user?._id,
    });

    return successResponse(res, result, 'Bill allocation successfully reverted.');
  } catch (error) {
    next(error);
  }
}

/**
 * Get manual allocation history for a party
 */
export async function getAllocationHistory(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { partyId } = req.params;

    if (!companyId || !partyId) {
      return errorResponse(res, 'Company ID and Party ID are required.', 'VALIDATION_ERROR', 400);
    }

    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, extractRawBranchParam(req), {
      strictConsolidatedPermission: true,
    });
    const history = await getPartyAllocationHistory(companyId, partyId, branchScope);
    return successResponse(res, history);
  } catch (error) {
    next(error);
  }
}

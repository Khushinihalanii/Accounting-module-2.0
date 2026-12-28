import mongoose from 'mongoose';
import InventoryVoucher, { GOODS_RECEIPT_TYPE } from '../models/InventoryVoucher.js';
import {
  approveGoodsReceipt,
  cancelGoodsReceipt,
  createGoodsReceipt,
  getGoodsReceipt,
  getNextGoodsReceiptNumber,
  listGoodsReceipts,
  rejectGoodsReceipt,
  submitGoodsReceipt,
  updateGoodsReceipt,
} from '../services/goodsReceiptService.js';
import {
  assertDocumentBranchAccess,
  extractRawBranchParam,
  hasEffectivePermission,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
} from '../utils/branchAccess.js';
import { successResponse } from '../utils/response.js';

const handler = (work) => async (req, res, next) => {
  try {
    await work(req, res);
  } catch (err) {
    next(err);
  }
};

/** Refuses a GRN of a branch the user is not assigned to. An unknown id is reported by the service. */
async function assertReceiptBranch(req, actionLabel) {
  const { companyId, id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return;
  const receipt = await InventoryVoucher.findOne({ _id: id, company: companyId, voucherType: GOODS_RECEIPT_TYPE })
    .select('branch')
    .lean();
  if (receipt) assertDocumentBranchAccess(req, receipt, actionLabel);
}

const writableBranch = (req, actionLabel) =>
  resolveAuthorizedWritableBranch(req, req.params.companyId, extractRawBranchParam(req, { preferBody: true }), {
    actionLabel,
  });

export const list = handler(async (req, res) => {
  const { companyId } = req.params;
  const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, extractRawBranchParam(req));
  successResponse(res, await listGoodsReceipts(companyId, req.query, branchScope));
});

export const nextNumber = handler(async (req, res) => {
  successResponse(res, { nextNumber: await getNextGoodsReceiptNumber(req.params.companyId) });
});

export const get = handler(async (req, res) => {
  await assertReceiptBranch(req, 'view GRNs for');
  successResponse(res, await getGoodsReceipt(req.params.companyId, req.params.id, req.user._id));
});

export const create = handler(async (req, res) => {
  const branch = await writableBranch(req, 'create GRNs for');
  successResponse(res, await createGoodsReceipt(req.params.companyId, branch, req.body || {}, req.user._id), 201);
});

export const update = handler(async (req, res) => {
  await assertReceiptBranch(req, 'edit GRNs for');
  const branch = await writableBranch(req, 'edit GRNs for');
  successResponse(
    res,
    await updateGoodsReceipt(req.params.companyId, req.params.id, branch, req.body || {}, req.user._id)
  );
});

export const submit = handler(async (req, res) => {
  await assertReceiptBranch(req, 'submit GRNs for');
  successResponse(res, await submitGoodsReceipt(req.params.companyId, req.params.id, req.user._id));
});

export const approve = handler(async (req, res) => {
  await assertReceiptBranch(req, 'approve GRNs for');
  successResponse(res, await approveGoodsReceipt(req.params.companyId, req.params.id, req.user._id));
});

export const reject = handler(async (req, res) => {
  await assertReceiptBranch(req, 'reject GRNs for');
  successResponse(res, await rejectGoodsReceipt(req.params.companyId, req.params.id, req.body?.reason, req.user._id));
});

export const cancel = handler(async (req, res) => {
  await assertReceiptBranch(req, 'cancel GRNs for');
  successResponse(
    res,
    await cancelGoodsReceipt(req.params.companyId, req.params.id, req.body?.reason, req.user._id, {
      canCancelApproved: hasEffectivePermission(req, 'purchasing.approve'),
    })
  );
});

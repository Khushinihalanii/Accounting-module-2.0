import { successResponse, errorResponse } from '../utils/response.js';
import * as svc from '../services/broilerMemberTransferService.js';

const KNOWN = new Set(['VALIDATION_ERROR', 'DUPLICATE_TRANSFER', 'INVALID_ID', 'INVALID_STATUS', 'NOT_FOUND']);
const handleErr = (res, err, next) =>
  KNOWN.has(err?.code) ? errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null) : next(err);
const cid = (req) => req.params.companyId || req.headers['x-company-id'] || null;

export const getNextCode = async (req, res, next) => {
  try { return successResponse(res, { nextDocumentNumber: await svc.getNextTransferCode(cid(req)) }); } catch (e) { return handleErr(res, e, next); }
};
export const getMemberOptions = async (req, res, next) => {
  try { return successResponse(res, await svc.getMemberTransferOptions(cid(req), req.query.fromBranchId || null, req)); } catch (e) { return handleErr(res, e, next); }
};
export const list = async (req, res, next) => {
  try { return successResponse(res, await svc.listMemberTransfers(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const getById = async (req, res, next) => {
  try { return successResponse(res, await svc.readMemberTransfer(cid(req), req.params.id, req)); } catch (e) { return handleErr(res, e, next); }
};
export const create = async (req, res, next) => {
  try { return successResponse(res, await svc.createMemberTransfer(cid(req), req.body, req.user?._id, req), 'Member Transfer draft created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const update = async (req, res, next) => {
  try { return successResponse(res, await svc.updateMemberTransfer(cid(req), req.params.id, req.body, req.user?._id, req), 'Member Transfer draft updated.'); } catch (e) { return handleErr(res, e, next); }
};
export const submit = async (req, res, next) => {
  try { return successResponse(res, await svc.submitMemberTransfer(cid(req), req.params.id, req.user?._id, req), 'Member Transfer submitted for approval.'); } catch (e) { return handleErr(res, e, next); }
};
export const approve = async (req, res, next) => {
  try { return successResponse(res, await svc.approveAndExecuteTransfer(cid(req), req.params.id, req.user?._id, req), 'Member Transfer approved and executed.'); } catch (e) { return handleErr(res, e, next); }
};
export const reject = async (req, res, next) => {
  try { return successResponse(res, await svc.rejectMemberTransfer(cid(req), req.params.id, req.body?.reason, req.user?._id, req), 'Member Transfer rejected.'); } catch (e) { return handleErr(res, e, next); }
};
export const cancel = async (req, res, next) => {
  try { return successResponse(res, await svc.cancelMemberTransfer(cid(req), req.params.id, req.body?.reason, req.user?._id, req), 'Member Transfer cancelled.'); } catch (e) { return handleErr(res, e, next); }
};
export const getHistory = async (req, res, next) => {
  try { return successResponse(res, await svc.getMemberTransferHistory(cid(req), req.params.id, req)); } catch (e) { return handleErr(res, e, next); }
};

import { successResponse, errorResponse } from '../utils/response.js';
import * as svc from '../services/broilerShedMaintenanceService.js';

const KNOWN = new Set(['VALIDATION_ERROR', 'INVALID_ID', 'INVALID_STATUS', 'SELF_APPROVAL_FORBIDDEN', 'NOT_FOUND']);
const handleErr = (res, err, next) =>
  KNOWN.has(err?.code) ? errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null) : next(err);
const cid = (req) => req.params.companyId || req.headers['x-company-id'] || null;

export const getNextCode = async (req, res, next) => {
  try { return successResponse(res, { nextDocumentNumber: await svc.getNextMaintenanceCode(cid(req)) }); } catch (e) { return handleErr(res, e, next); }
};
export const getOptions = async (req, res, next) => {
  try { return successResponse(res, await svc.getMaintenanceOptions(cid(req), req.query.branchId || null, req)); } catch (e) { return handleErr(res, e, next); }
};
export const list = async (req, res, next) => {
  try { return successResponse(res, await svc.listMaintenances(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const getById = async (req, res, next) => {
  try { return successResponse(res, await svc.readMaintenance(cid(req), req.params.id, req)); } catch (e) { return handleErr(res, e, next); }
};
export const create = async (req, res, next) => {
  try { return successResponse(res, await svc.createMaintenance(cid(req), req.body, req.user?._id, req), 'Shed Maintenance draft created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const update = async (req, res, next) => {
  try { return successResponse(res, await svc.updateMaintenance(cid(req), req.params.id, req.body, req.user?._id, req), 'Shed Maintenance draft updated.'); } catch (e) { return handleErr(res, e, next); }
};
export const submit = async (req, res, next) => {
  try { return successResponse(res, await svc.submitMaintenance(cid(req), req.params.id, req.user?._id, req), 'Submitted for approval.'); } catch (e) { return handleErr(res, e, next); }
};
export const approve = async (req, res, next) => {
  try { return successResponse(res, await svc.approveMaintenance(cid(req), req.params.id, req.user?._id, req), 'Maintenance approved and capacity updated.'); } catch (e) { return handleErr(res, e, next); }
};
export const reject = async (req, res, next) => {
  try { return successResponse(res, await svc.rejectMaintenance(cid(req), req.params.id, req.body?.reason, req.user?._id, req), 'Maintenance rejected.'); } catch (e) { return handleErr(res, e, next); }
};
export const getHistory = async (req, res, next) => {
  try { return successResponse(res, await svc.getMaintenanceHistory(cid(req), req.params.id, req)); } catch (e) { return handleErr(res, e, next); }
};

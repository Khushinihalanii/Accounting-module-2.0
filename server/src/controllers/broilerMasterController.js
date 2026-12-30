import { successResponse, errorResponse } from '../utils/response.js';
import * as svc from '../services/broilerMasterService.js';

const KNOWN_CODES = new Set([
  'VALIDATION_ERROR', 'DUPLICATE_RECORD', 'INVALID_ID', 'NOT_FOUND',
  'INVALID_IFSC', 'IFSC_NOT_FOUND', 'IFSC_LOOKUP_UNAVAILABLE',
]);

const handleErr = (res, err, next) =>
  KNOWN_CODES.has(err?.code)
    ? errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null)
    : next(err);

const cid = (req) => req.params.companyId || req.headers['x-company-id'] || null;

export const getLookups = async (req, res, next) => {
  try { return successResponse(res, await svc.getBroilerLookups(cid(req), req)); } catch (e) { return handleErr(res, e, next); }
};
export const lookupIfsc = async (req, res, next) => {
  try { return successResponse(res, await svc.lookupBroilerIfsc(req.params.ifscCode)); } catch (e) { return handleErr(res, e, next); }
};

export const listShgs = async (req, res, next) => {
  try { return successResponse(res, await svc.listShgs(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const createShg = async (req, res, next) => {
  try { return successResponse(res, await svc.createShg(cid(req), req.body, req.user?._id, req), 'SHG created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const updateShg = async (req, res, next) => {
  try { return successResponse(res, await svc.updateShg(cid(req), req.params.id, req.body, req.user?._id, req), 'SHG updated.'); } catch (e) { return handleErr(res, e, next); }
};
export const toggleShgStatus = async (req, res, next) => {
  try { return successResponse(res, await svc.toggleShgStatus(cid(req), req.params.id, req.user?._id, req), 'SHG status updated.'); } catch (e) { return handleErr(res, e, next); }
};

export const listMembers = async (req, res, next) => {
  try { return successResponse(res, await svc.listMembers(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const getNextMemberCode = async (req, res, next) => {
  try { return successResponse(res, { nextMemberCode: await svc.getNextMemberCode(cid(req)) }); } catch (e) { return handleErr(res, e, next); }
};
export const createMember = async (req, res, next) => {
  try { return successResponse(res, await svc.createMember(cid(req), req.body, req.user?._id, req), 'Member created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const updateMember = async (req, res, next) => {
  try { return successResponse(res, await svc.updateMember(cid(req), req.params.id, req.body, req.user?._id, req), 'Member updated.'); } catch (e) { return handleErr(res, e, next); }
};
export const toggleMemberStatus = async (req, res, next) => {
  try { return successResponse(res, await svc.toggleMemberStatus(cid(req), req.params.id, req.user?._id, req), 'Member status updated.'); } catch (e) { return handleErr(res, e, next); }
};

export const listMemberSheds = async (req, res, next) => {
  try { return successResponse(res, await svc.listMemberSheds(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const createMemberShed = async (req, res, next) => {
  try { return successResponse(res, await svc.createMemberShed(cid(req), req.body, req.user?._id, req), 'Member Shed created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const updateMemberShed = async (req, res, next) => {
  try { return successResponse(res, await svc.updateMemberShed(cid(req), req.params.id, req.body, req.user?._id, req), 'Member Shed updated.'); } catch (e) { return handleErr(res, e, next); }
};
export const toggleMemberShedStatus = async (req, res, next) => {
  try { return successResponse(res, await svc.toggleMemberShedStatus(cid(req), req.params.id, req.user?._id, req), 'Member Shed status updated.'); } catch (e) { return handleErr(res, e, next); }
};

export const listSupervisorMappings = async (req, res, next) => {
  try { return successResponse(res, await svc.listSupervisorMappings(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const createSupervisorMapping = async (req, res, next) => {
  try { return successResponse(res, await svc.createSupervisorMapping(cid(req), req.body, req.user?._id, req), 'Supervisor Mapping created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const toggleSupervisorMappingStatus = async (req, res, next) => {
  try { return successResponse(res, await svc.toggleSupervisorMappingStatus(cid(req), req.params.id, req.user?._id, req), 'Mapping status updated.'); } catch (e) { return handleErr(res, e, next); }
};

export const listAgreements = async (req, res, next) => {
  try { return successResponse(res, await svc.listAgreements(cid(req), req.query, req)); } catch (e) { return handleErr(res, e, next); }
};
export const createAgreement = async (req, res, next) => {
  try { return successResponse(res, await svc.createAgreement(cid(req), req.body, req.user?._id, req), 'Agreement created.', 201); } catch (e) { return handleErr(res, e, next); }
};
export const decideAgreement = async (req, res, next) => {
  try { return successResponse(res, await svc.decideAgreement(cid(req), req.params.id, req.body?.action, req.user?._id, req), 'Agreement decision recorded.'); } catch (e) { return handleErr(res, e, next); }
};

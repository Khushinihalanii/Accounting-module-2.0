import { successResponse, errorResponse } from '../utils/response.js';
import { resolveAssignedCompanyIds, getClientIp } from '../utils/tenantScope.js';
import { MasterDeleteError, deleteMasterRecord } from '../services/masterDeleteService.js';

/** DELETE /:id for one master; routes under /companies/:companyId only reach that company's records. */
export const deleteMasterHandler = (type) => async (req, res, next) => {
  try {
    const { message, ...deleted } = await deleteMasterRecord(type, req.params.id, {
      companyId: req.params.companyId || null,
      isSuperAdmin: req.isSuperAdmin,
      assignedCompanyIds: resolveAssignedCompanyIds(req.user),
      actorUserId: req.user._id,
      ipAddress: getClientIp(req),
    });
    return successResponse(res, deleted, message);
  } catch (err) {
    if (err instanceof MasterDeleteError) {
      return errorResponse(res, err.message, err.code, err.statusCode, err.details);
    }
    return next(err);
  }
};

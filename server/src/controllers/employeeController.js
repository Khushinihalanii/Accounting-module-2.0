import mongoose from 'mongoose';
import {
  getNextEmployeeCode,
  createEmployee as serviceCreateEmployee,
  getEmployeeById as serviceGetEmployeeById,
  listEmployees as serviceListEmployees,
  updateEmployee as serviceUpdateEmployee,
  toggleEmployeeStatus as serviceToggleEmployeeStatus,
  deleteEmployee as serviceDeleteEmployee,
  getReportingManagerOptions,
} from '../services/employeeService.js';
import { successResponse, errorResponse } from '../utils/response.js';

function getCompanyId(req) {
  const candidates = [
    req.params.companyId,
    req.company?._id?.toString(),
    req.headers['x-company-id'],
    req.body?.companyId,
    req.query.companyId,
  ];
  for (const val of candidates) {
    if (val && val !== 'undefined' && val !== 'null') {
      return val.toString();
    }
  }
  return null;
}

export async function getNextCode(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }
    const branchId = req.query.branchId || req.query.branch || null;
    const nextCode = await getNextEmployeeCode(companyId, branchId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function listEmployees(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const result = await serviceListEmployees(companyId, req.query);
    return successResponse(res, {
      employees: result.employees,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      stats: result.stats,
      departments: result.departments,
    });
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeById(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const employee = await serviceGetEmployeeById(companyId, id);
    return successResponse(res, employee);
  } catch (err) {
    next(err);
  }
}

export async function createEmployee(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const employee = await serviceCreateEmployee(companyId, req.body, req.user?._id);
    return successResponse(res, employee, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateEmployee(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const employee = await serviceUpdateEmployee(companyId, id, req.body, req.user?._id);
    return successResponse(res, employee);
  } catch (err) {
    next(err);
  }
}

export async function toggleEmployeeStatus(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const employee = await serviceToggleEmployeeStatus(companyId, id, req.body?.status, req.user?._id);
    return successResponse(res, employee);
  } catch (err) {
    next(err);
  }
}

export async function deleteEmployee(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const result = await serviceDeleteEmployee(companyId, id);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getReportingManagers(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }

    const managers = await getReportingManagerOptions(companyId, req.query?.excludeId);
    return successResponse(res, managers);
  } catch (err) {
    next(err);
  }
}

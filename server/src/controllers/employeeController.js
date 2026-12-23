import mongoose from 'mongoose';
import {
  getNextEmployeeCode,
  getNextEmployeeAccountingCode,
  getEmployeeTdsSections,
  lookupBankByIfsc,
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

function stripComputedFields(body = {}) {
  const safe = { ...body };
  delete safe.yearsWorked;
  return safe;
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

export async function getNextAccountingCode(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }
    const nextAccountingCode = await getNextEmployeeAccountingCode(companyId);
    return successResponse(res, { nextAccountingCode });
  } catch (err) {
    next(err);
  }
}

export async function getTdsSections(req, res, next) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Company context is required.', 'VALIDATION_ERROR', 400);
    }
    const sections = await getEmployeeTdsSections(companyId);
    return successResponse(res, { sections });
  } catch (err) {
    next(err);
  }
}

export async function lookupIfsc(req, res, next) {
  try {
    const result = await lookupBankByIfsc(req.params.ifscCode);
    return successResponse(res, result, 'IFSC lookup successful');
  } catch (err) {
    if (err?.code === 'INVALID_IFSC' || err?.code === 'IFSC_NOT_FOUND' || err?.code === 'IFSC_LOOKUP_UNAVAILABLE') {
      return errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null);
    }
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

    const employee = await serviceCreateEmployee(companyId, stripComputedFields(req.body), req.user?._id);
    return successResponse(res, employee, 'Employee created successfully', 201);
  } catch (err) {
    if (err?.code === 'VALIDATION_ERROR' || err?.code === 'DUPLICATE_EMPLOYEE_FIELD' || err?.code === 'DUPLICATE_ACCOUNTING_CODE') {
      return errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null);
    }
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

    const employee = await serviceUpdateEmployee(companyId, id, stripComputedFields(req.body), req.user?._id);
    return successResponse(res, employee);
  } catch (err) {
    if (err?.code === 'VALIDATION_ERROR' || err?.code === 'DUPLICATE_EMPLOYEE_FIELD' || err?.code === 'DUPLICATE_ACCOUNTING_CODE') {
      return errorResponse(res, err.message, err.code, err.statusCode || 400, err.details || null);
    }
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
    if (err?.code === 'EMPLOYEE_HAS_FINANCIAL_PROFILE' || err?.code === 'EMPLOYEE_HAS_SUBORDINATES') {
      return errorResponse(res, err.message, err.code, err.statusCode || 409, err.details || null);
    }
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

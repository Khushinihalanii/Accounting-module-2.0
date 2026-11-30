import { successResponse, errorResponse } from '../utils/response.js';
import {
  getNextEmployeeCode,
  createEmployee as serviceCreateEmployee,
  listEmployees as serviceListEmployees,
  getEmployeeById as serviceGetEmployeeById,
  updateEmployee as serviceUpdateEmployee,
  toggleEmployeeStatus as serviceToggleEmployeeStatus,
  deleteEmployee as serviceDeleteEmployee,
} from '../services/employeeService.js';

function resolveCompanyId(req) {
  return req.params.companyId || req.body.company || req.query.companyId || req.headers['x-company-id'] || null;
}

export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const branchId = req.query.branchId || req.query.branch || null;
    const nextCode = await getNextEmployeeCode(companyId, branchId);
    return successResponse(res, { nextCode });
  } catch (err) {
    next(err);
  }
}

export async function createEmployee(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const employee = await serviceCreateEmployee(companyId, req.body, req.user?._id);
    return successResponse(res, { employee }, 'Employee created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function listEmployees(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await serviceListEmployees(companyId, req.query);
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const employee = await serviceGetEmployeeById(companyId, req.params.id);
    return successResponse(res, { employee });
  } catch (err) {
    next(err);
  }
}

export async function updateEmployee(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const employee = await serviceUpdateEmployee(companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, { employee }, 'Employee updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function toggleEmployeeStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const employee = await serviceToggleEmployeeStatus(companyId, req.params.id, req.user?._id);
    return successResponse(res, { employee }, `Employee status changed to ${employee.status}.`);
  } catch (err) {
    next(err);
  }
}

export async function deleteEmployee(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await serviceDeleteEmployee(companyId, req.params.id);
    return successResponse(res, result, result.message);
  } catch (err) {
    next(err);
  }
}

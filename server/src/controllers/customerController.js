import { successResponse, errorResponse } from '../utils/response.js';
import {
  createCustomer as serviceCreateCustomer,
  listCustomers as serviceListCustomers,
  getCustomerById as serviceGetCustomerById,
  updateCustomer as serviceUpdateCustomer,
  toggleCustomerStatus as serviceToggleCustomerStatus,
  deleteCustomer as serviceDeleteCustomer,
  getNextCustomerCode as serviceGetNextCustomerCode,
  getBuyerHierarchy as serviceGetBuyerHierarchy,
  getSubBuyers as serviceGetSubBuyers,
  getConsolidatedBuyerBalance as serviceGetConsolidatedBuyerBalance,
} from '../services/customerService.js';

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
 * Get next available customer code preview (e.g. CUST-0001)
 */
export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const nextCode = await serviceGetNextCustomerCode(companyId);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new Customer
 */
export async function createCustomer(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const customer = await serviceCreateCustomer(companyId, req.body, req.user?._id);
    return successResponse(res, customer, 'Customer created successfully.', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * List customers with filtering, search, and pagination
 */
export async function listCustomers(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceListCustomers(companyId, req.query);
    return successResponse(res, result);
  } catch (error) {
    next(error);
  }
}

/**
 * Get customer details by ID
 */
export async function getCustomerById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const customer = await serviceGetCustomerById(companyId, id);
    return successResponse(res, customer);
  } catch (error) {
    next(error);
  }
}

/**
 * Update an existing customer
 */
export async function updateCustomer(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const customer = await serviceUpdateCustomer(companyId, id, req.body, req.user?._id);
    return successResponse(res, customer, 'Customer updated successfully.');
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle customer active/inactive status
 */
export async function toggleCustomerStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const customer = await serviceToggleCustomerStatus(companyId, id, req.user?._id);
    return successResponse(
      res,
      customer,
      `Customer marked as ${customer.status}.`
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a customer
 */
export async function deleteCustomer(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceDeleteCustomer(companyId, id, req.user?._id);
    return successResponse(res, result, result.message);
  } catch (error) {
    next(error);
  }
}

/**
 * Get full buyer hierarchy (Main buyers with nested sub-buyers and standalone buyers)
 */
export async function getBuyerHierarchy(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const hierarchy = await serviceGetBuyerHierarchy(companyId);
    return successResponse(res, hierarchy);
  } catch (error) {
    next(error);
  }
}

/**
 * Get all sub-buyers mapped under a main buyer with outstanding balances
 */
export async function getSubBuyers(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const subBuyers = await serviceGetSubBuyers(companyId, id);
    return successResponse(res, subBuyers);
  } catch (error) {
    next(error);
  }
}

/**
 * Get consolidated balance for a main buyer + all its sub-buyers
 */
export async function getConsolidatedBalance(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const balance = await serviceGetConsolidatedBuyerBalance(companyId, id);
    return successResponse(res, balance);
  } catch (error) {
    next(error);
  }
}

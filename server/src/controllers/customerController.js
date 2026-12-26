import { successResponse, errorResponse } from '../utils/response.js';
import { hasEffectivePermission } from '../utils/branchAccess.js';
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
import {
  getNextBuyerAccountingCode as serviceGetNextBuyerAccountingCode,
  getBuyerProfileDropdownData as serviceGetBuyerProfileDropdownData,
  lookupBuyerIFSC as serviceLookupBuyerIFSC,
  createBuyerProfile as serviceCreateBuyerProfile,
  updateBuyerProfile as serviceUpdateBuyerProfile,
  getBuyerProfileById as serviceGetBuyerProfileById,
  getBuyerProfiles as serviceGetBuyerProfiles,
  approveBuyerCreditLimit as serviceApproveBuyerCreditLimit,
  deleteBuyerProfile as serviceDeleteBuyerProfile,
} from '../services/buyerProfileService.js';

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
    const customer = await serviceCreateCustomer(companyId, req.body, req.user?._id, {
      canEditOpeningBalance: hasEffectivePermission(req, 'ledgers.update'),
    });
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
    const customer = await serviceUpdateCustomer(companyId, id, req.body, req.user?._id, {
      canEditOpeningBalance: hasEffectivePermission(req, 'ledgers.update'),
    });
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

export async function getNextAccountingCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const nextAccountingCode = await serviceGetNextBuyerAccountingCode(companyId);
    return successResponse(res, { nextAccountingCode });
  } catch (error) {
    next(error);
  }
}

export async function getBuyerDropdownData(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const data = await serviceGetBuyerProfileDropdownData(companyId);
    return successResponse(res, data);
  } catch (error) {
    next(error);
  }
}

export async function lookupIfsc(req, res, next) {
  try {
    const result = await serviceLookupBuyerIFSC(req.params.ifscCode);
    return successResponse(res, result, 'IFSC lookup successful.');
  } catch (error) {
    if (error?.code === 'INVALID_IFSC' || error?.code === 'IFSC_NOT_FOUND' || error?.code === 'IFSC_LOOKUP_UNAVAILABLE') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400, error.details || null);
    }
    next(error);
  }
}

export async function listBuyerProfiles(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const data = await serviceGetBuyerProfiles(companyId, req.query);
    return successResponse(res, data);
  } catch (error) {
    next(error);
  }
}

export async function getBuyerProfile(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const buyer = await serviceGetBuyerProfileById(companyId, req.params.id);
    return successResponse(res, buyer);
  } catch (error) {
    next(error);
  }
}

export async function createBuyerProfileHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const buyer = await serviceCreateBuyerProfile(companyId, req.body, req.user?._id);
    return successResponse(res, buyer, 'Buyer Profile created successfully.', 201);
  } catch (error) {
    if (error?.code === 'VALIDATION_ERROR' || error?.code === 'DUPLICATE_BUYER_PAN' || error?.code === 'DUPLICATE_ACCOUNTING_CODE') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400, error.details || null);
    }
    next(error);
  }
}

export async function updateBuyerProfileHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const buyer = await serviceUpdateBuyerProfile(companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, buyer, 'Buyer Profile updated successfully.');
  } catch (error) {
    if (error?.code === 'VALIDATION_ERROR' || error?.code === 'DUPLICATE_BUYER_PAN' || error?.code === 'DUPLICATE_ACCOUNTING_CODE') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400, error.details || null);
    }
    next(error);
  }
}

export async function approveCreditLimitHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const buyer = await serviceApproveBuyerCreditLimit(companyId, req.params.id, req.body?.decision, req.user?._id);
    return successResponse(res, buyer, `Buyer credit limit ${buyer.creditLimitApprovalStatus}.`);
  } catch (error) {
    if (error?.code === 'INVALID_DECISION' || error?.code === 'CREDIT_LIMIT_NOT_ENABLED') {
      return errorResponse(res, error.message, error.code, error.statusCode || 400);
    }
    next(error);
  }
}

export async function deleteBuyerProfileHandler(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    const result = await serviceDeleteBuyerProfile(companyId, req.params.id);
    return successResponse(res, result, result.message);
  } catch (error) {
    if (error?.code === 'BUYER_HAS_SUB_BUYERS') {
      return errorResponse(res, error.message, error.code, error.statusCode || 409);
    }
    next(error);
  }
}

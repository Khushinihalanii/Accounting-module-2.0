import { successResponse, errorResponse } from '../utils/response.js';
import {
  createAgent as serviceCreateAgent,
  listAgents as serviceListAgents,
  getAgentById as serviceGetAgentById,
  updateAgent as serviceUpdateAgent,
  toggleAgentStatus as serviceToggleAgentStatus,
  deleteAgent as serviceDeleteAgent,
  getNextAgentCode as serviceGetNextAgentCode,
} from '../services/agentService.js';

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
 * Get next available agent code preview (e.g. AGT-0001)
 */
export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const nextCode = await serviceGetNextAgentCode(companyId);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new Agent
 */
export async function createAgent(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const agent = await serviceCreateAgent(companyId, req.body, req.user?._id);
    return successResponse(res, agent, 'Agent / Broker created successfully.', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * List agents with filtering, search, and pagination
 */
export async function listAgents(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceListAgents(companyId, req.query);
    return successResponse(res, result);
  } catch (error) {
    next(error);
  }
}

/**
 * Get agent details by ID
 */
export async function getAgentById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const agent = await serviceGetAgentById(companyId, id);
    return successResponse(res, agent);
  } catch (error) {
    next(error);
  }
}

/**
 * Update an existing agent
 */
export async function updateAgent(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const agent = await serviceUpdateAgent(companyId, id, req.body, req.user?._id);
    return successResponse(res, agent, 'Agent / Broker updated successfully.');
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle agent status (Active <-> Inactive)
 */
export async function toggleAgentStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const agent = await serviceToggleAgentStatus(companyId, id, req.user?._id);
    return successResponse(
      res,
      agent,
      `Agent is now ${agent.status}.`
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Delete an agent
 */
export async function deleteAgent(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await serviceDeleteAgent(companyId, id);
    return successResponse(res, result, 'Agent / Broker deleted successfully.');
  } catch (error) {
    next(error);
  }
}

import { apiRequest } from './client.js';

export const agentsApi = {
  /**
   * List agents with search, status filter, agentType, commissionType, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.agentType) query.append('agentType', params.agentType);
    if (params.commissionType) query.append('commissionType', params.commissionType);
    if (params.tdsApplicable !== undefined) query.append('tdsApplicable', params.tdsApplicable);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/agents${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single agent by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/agents/${id}`);
  },

  /**
   * Get next available sequential agent code (e.g. AGT-0001)
   */
  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/agents/next-code`);
  },

  /**
   * Create a new agent
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/agents`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing agent
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/agents/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle agent status (Active <-> Inactive)
   */
  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/agents/${id}/status`, {
      method: 'PATCH',
    });
  },

  /**
   * Delete an agent
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/agents/${id}`, {
      method: 'DELETE',
    });
  },
};

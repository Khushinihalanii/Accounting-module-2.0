import { apiRequest } from './client.js';

export const contractorsApi = {
  /**
   * List contractors with search, status filter, contractorType, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.contractorType) query.append('contractorType', params.contractorType);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.tdsApplicable !== undefined) query.append('tdsApplicable', params.tdsApplicable);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/contractors${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single contractor by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/contractors/${id}`);
  },

  /**
   * Get next available sequential contractor code (e.g. CON-0001)
   */
  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/contractors/next-code`);
  },

  /**
   * Create a new contractor
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/contractors`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing contractor
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/contractors/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle contractor status (Active <-> Inactive)
   */
  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/contractors/${id}/status`, {
      method: 'PATCH',
    });
  },

  /**
   * Delete a contractor
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/contractors/${id}`, {
      method: 'DELETE',
    });
  },
};

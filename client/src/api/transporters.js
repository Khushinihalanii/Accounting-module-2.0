import { apiRequest } from './client.js';

export const transportersApi = {
  /**
   * List transporters with search, status filter, transporterType, transportMode, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.transporterType) query.append('transporterType', params.transporterType);
    if (params.transportMode) query.append('transportMode', params.transportMode);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/transporters${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single transporter by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/transporters/${id}`);
  },

  /**
   * Get next available sequential transporter code (e.g. TRN-0001)
   */
  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/transporters/next-code`);
  },

  /**
   * Create a new transporter
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/transporters`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing transporter
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/transporters/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle transporter status (Active <-> Inactive)
   */
  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/transporters/${id}/status`, {
      method: 'PATCH',
    });
  },

  /**
   * Delete a transporter
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/transporters/${id}`, {
      method: 'DELETE',
    });
  },
};

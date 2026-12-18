import { apiRequest } from './client.js';

export const vendorsApi = {
  /**
   * List vendors with search, status filter, vendorType, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.vendorType) query.append('vendorType', params.vendorType);
    if (params.partyRole) query.append('partyRole', params.partyRole);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/vendors${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single vendor by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}`);
  },

  /**
   * Get next available sequential unit-wise Party code (e.g. JAM-PTY-001 or PTY-001)
   */
  getNextCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/vendors/next-code${qs}`);
  },

  /**
   * Create a new vendor
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/vendors`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing vendor
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle vendor status (Active <-> Inactive)
   */
  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}/status`, {
      method: 'PATCH',
    });
  },

  /**
   * Delete a vendor
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}`, {
      method: 'DELETE',
    });
  },
};

import { apiRequest } from './client.js';

export const employeeFinancialProfilesApi = {
  /**
   * List financial profiles with search, status, branch, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.employeeId) query.append('employeeId', params.employeeId);
    if (params.salaryType) query.append('salaryType', params.salaryType);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/employee-financial-profiles${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single financial profile by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/employee-financial-profiles/${id}`);
  },

  /**
   * Get next available sequential profile code (e.g. EMP-FIN-0001)
   */
  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/employee-financial-profiles/next-code`);
  },

  /**
   * Create a new employee financial profile
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/employee-financial-profiles`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing financial profile
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/employee-financial-profiles/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle profile status
   */
  toggleStatus: (companyId, id, status = null) => {
    return apiRequest(`/companies/${companyId}/employee-financial-profiles/${id}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  /**
   * Delete a financial profile
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/employee-financial-profiles/${id}`, {
      method: 'DELETE',
    });
  },
};

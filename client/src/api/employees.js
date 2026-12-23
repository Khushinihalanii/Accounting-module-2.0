import { apiRequest } from './client.js';

export const employeesApi = {
  /**
   * List employees with search, status, department, branch, employmentType, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.department) query.append('department', params.department);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.employmentType) query.append('employmentType', params.employmentType);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/employees${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single employee by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/employees/${id}`);
  },

  /**
   * Get next available sequential unit-wise employee code (e.g. JAM-EMP-001 or EMP-001)
   */
  getNextCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/employees/next-code${qs}`);
  },

  /**
   * Get next available company-wise accounting code (e.g. ACC-EMP-0001)
   */
  getNextAccountingCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/employees/next-accounting-code`);
  },

  /**
   * Get active TDS sections configured for the company
   */
  getTdsSections: (companyId) => {
    return apiRequest(`/companies/${companyId}/employees/tds-sections`);
  },

  /**
   * Lookup Bank Name and Branch from a valid IFSC code
   */
  lookupIfsc: (companyId, ifscCode) => {
    return apiRequest(`/companies/${companyId}/employees/ifsc/${encodeURIComponent(String(ifscCode || '').trim().toUpperCase())}`);
  },

  /**
   * Get reporting managers list for dropdown
   */
  getManagers: (companyId, excludeId = null) => {
    const qs = excludeId ? `?excludeId=${excludeId}` : '';
    return apiRequest(`/companies/${companyId}/employees/managers${qs}`);
  },

  /**
   * Create a new employee
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/employees`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing employee
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/employees/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle or update employee status
   */
  toggleStatus: (companyId, id, status = null) => {
    return apiRequest(`/companies/${companyId}/employees/${id}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  /**
   * Delete an employee
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/employees/${id}`, {
      method: 'DELETE',
    });
  },
};

export default employeesApi;

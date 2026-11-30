import { apiRequest } from './client.js';

export const employeesApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.branchId) query.append('branchId', params.branchId);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/employees${qs ? `?${qs}` : ''}`);
  },
  get: (companyId, id) => apiRequest(`/companies/${companyId}/employees/${id}`),
  getNextCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/employees/next-code${qs}`);
  },
  create: (companyId, data) =>
    apiRequest(`/companies/${companyId}/employees`, { method: 'POST', body: data }),
  update: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/employees/${id}`, { method: 'PUT', body: data }),
  toggleStatus: (companyId, id) =>
    apiRequest(`/companies/${companyId}/employees/${id}/status`, { method: 'PATCH' }),
  delete: (companyId, id) =>
    apiRequest(`/companies/${companyId}/employees/${id}`, { method: 'DELETE' }),
};

export default employeesApi;

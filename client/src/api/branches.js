import { apiRequest } from './client.js';

export const branchesApi = {
  getNextCode: (companyId, name = '') =>
    apiRequest(`/companies/${companyId}/branches/next-code${name ? `?name=${encodeURIComponent(name)}` : ''}`),
  listByCompany: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/branches${qs ? `?${qs}` : ''}`);
  },
  createForCompany: (companyId, data) => apiRequest(`/companies/${companyId}/branches`, { method: 'POST', body: data }),
  getById: (id) => apiRequest(`/branches/${id}`),
  update: (id, data) => apiRequest(`/branches/${id}`, { method: 'PATCH', body: data }),
  updateStatus: (id, status) => apiRequest(`/branches/${id}/status`, { method: 'PATCH', body: { status } }),
  delete: (id, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/branches/${id}${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
  },
};

export const listBranches = (companyId, params) => branchesApi.listByCompany(companyId, params);


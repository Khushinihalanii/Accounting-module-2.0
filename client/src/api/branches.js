import { apiRequest } from './client.js';

export const branchesApi = {
  getNextCode: (companyId, options = '') => {
    const params = new URLSearchParams();
    if (typeof options === 'string') {
      if (options) params.set('name', options);
    } else if (options && typeof options === 'object') {
      if (options.name) params.set('name', options.name);
      if (options.prefix) params.set('prefix', options.prefix);
    }
    const qs = params.toString();
    return apiRequest(`/companies/${companyId}/branches/next-code${qs ? `?${qs}` : ''}`);
  },
  listByCompany: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/branches${qs ? `?${qs}` : ''}`);
  },
  list: (companyId, params = {}) => branchesApi.listByCompany(companyId, params),
  getAll: (companyId, params = {}) => branchesApi.listByCompany(companyId, params),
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


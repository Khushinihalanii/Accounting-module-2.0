import { apiRequest } from './client.js';

export const companiesApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies${qs ? `?${qs}` : ''}`);
  },
  getById: (id) => apiRequest(`/companies/${id}`),
  create: (data) => apiRequest('/companies', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/companies/${id}`, { method: 'PATCH', body: data }),
  updateStatus: (id, status) => apiRequest(`/companies/${id}/status`, { method: 'PATCH', body: { status } }),
  getLastEntry: (id) => apiRequest(`/companies/${id}/last-entry`),
};

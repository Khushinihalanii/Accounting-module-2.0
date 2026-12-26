import { apiRequest } from './client.js';

export const companiesApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies${qs ? `?${qs}` : ''}`);
  },
  getCurrencies: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/currencies${qs ? `?${qs}` : ''}`);
  },
  checkDuplicates: (data) =>
    apiRequest('/companies/check-duplicates', {
      method: 'POST',
      body: data,
      silent: true,
    }),
  getById: (id) => apiRequest(`/companies/${id}`),
  create: (data) => apiRequest('/companies', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/companies/${id}`, { method: 'PATCH', body: data }),
  updateStatus: (id, status) => apiRequest(`/companies/${id}/status`, { method: 'PATCH', body: { status } }),
  getDeletionCheck: (id) => apiRequest(`/companies/${id}/deletion-check`),
  remove: (id) => apiRequest(`/companies/${id}`, { method: 'DELETE' }),
  getLastEntry: (id) => apiRequest(`/companies/${id}/last-entry`),
};

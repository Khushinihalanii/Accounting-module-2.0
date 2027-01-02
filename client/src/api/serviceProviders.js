import { apiRequest } from './client.js';

export const serviceProvidersApi = {
  getNextCode: (companyId) => apiRequest(`/companies/${companyId}/service-providers/next-code`),
  getOptions: (companyId) => apiRequest(`/companies/${companyId}/service-providers/options`),
  getDropdown: (companyId, search = '') => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return apiRequest(`/companies/${companyId}/service-providers/dropdown${qs}`);
  },
  lookupIfsc: (companyId, ifscCode) =>
    apiRequest(`/companies/${companyId}/service-providers/ifsc/${encodeURIComponent(String(ifscCode || '').trim().toUpperCase())}`),
  list: (companyId, params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status) qs.set('status', params.status);
    if (params.accountSubType) qs.set('accountSubType', params.accountSubType);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiRequest(`/companies/${companyId}/service-providers${q ? `?${q}` : ''}`);
  },
  get: (companyId, id) => apiRequest(`/companies/${companyId}/service-providers/${id}`),
  create: (companyId, data) => apiRequest(`/companies/${companyId}/service-providers`, { method: 'POST', body: data }),
  update: (companyId, id, data) => apiRequest(`/companies/${companyId}/service-providers/${id}`, { method: 'PUT', body: data }),
  toggleStatus: (companyId, id) => apiRequest(`/companies/${companyId}/service-providers/${id}/status`, { method: 'PATCH' }),
  remove: (companyId, id) => apiRequest(`/companies/${companyId}/service-providers/${id}`, { method: 'DELETE' }),
};

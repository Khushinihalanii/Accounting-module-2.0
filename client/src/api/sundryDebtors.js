import { apiRequest } from './client.js';

export const sundryDebtorsApi = {
  getNextCode: (companyId) => apiRequest(`/companies/${companyId}/sundry-debtors/next-code`),
  getOptions: (companyId) => apiRequest(`/companies/${companyId}/sundry-debtors/options`),
  getDropdown: (companyId, search = '') => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return apiRequest(`/companies/${companyId}/sundry-debtors/dropdown${qs}`);
  },
  lookupIfsc: (companyId, ifscCode) =>
    apiRequest(`/companies/${companyId}/sundry-debtors/ifsc/${encodeURIComponent(String(ifscCode || '').trim().toUpperCase())}`),
  list: (companyId, params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiRequest(`/companies/${companyId}/sundry-debtors${q ? `?${q}` : ''}`);
  },
  getById: (companyId, id) => apiRequest(`/companies/${companyId}/sundry-debtors/${id}`),
  create: (companyId, data) => apiRequest(`/companies/${companyId}/sundry-debtors`, { method: 'POST', body: data }),
  update: (companyId, id, data) => apiRequest(`/companies/${companyId}/sundry-debtors/${id}`, { method: 'PUT', body: data }),
  toggleStatus: (companyId, id) => apiRequest(`/companies/${companyId}/sundry-debtors/${id}/status`, { method: 'PATCH' }),
  remove: (companyId, id) => apiRequest(`/companies/${companyId}/sundry-debtors/${id}`, { method: 'DELETE' }),
};

export default sundryDebtorsApi;

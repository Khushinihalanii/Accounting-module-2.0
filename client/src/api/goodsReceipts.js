import { apiRequest } from './client.js';

const root = (companyId) => `/companies/${companyId}/inventory-vouchers/goods-receipts`;

export const goodsReceiptsApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') query.append(key, value);
    });
    const qs = query.toString();
    return apiRequest(`${root(companyId)}${qs ? `?${qs}` : ''}`);
  },
  getNextNumber: (companyId) => apiRequest(`${root(companyId)}/next-number`),
  get: (companyId, id) => apiRequest(`${root(companyId)}/${id}`),
  create: (companyId, data) => apiRequest(root(companyId), { method: 'POST', body: data }),
  update: (companyId, id, data) => apiRequest(`${root(companyId)}/${id}`, { method: 'PUT', body: data }),
  submit: (companyId, id) => apiRequest(`${root(companyId)}/${id}/submit`, { method: 'POST' }),
  approve: (companyId, id) => apiRequest(`${root(companyId)}/${id}/approve`, { method: 'POST' }),
  reject: (companyId, id, reason) => apiRequest(`${root(companyId)}/${id}/reject`, { method: 'POST', body: { reason } }),
  cancel: (companyId, id, reason) => apiRequest(`${root(companyId)}/${id}/cancel`, { method: 'POST', body: { reason } }),
};

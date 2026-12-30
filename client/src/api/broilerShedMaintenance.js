import { apiRequest } from './client.js';

const base = (cid) => `/companies/${cid}/broiler/shed-maintenance`;

export const broilerShedMaintenanceApi = {
  getNextCode: (cid) => apiRequest(`${base(cid)}/next-code`),
  getOptions: (cid, branchId = '') => apiRequest(`${base(cid)}/options${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`),
  list: (cid, params = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status) qs.set('status', params.status);
    const q = qs.toString();
    return apiRequest(`${base(cid)}${q ? `?${q}` : ''}`);
  },
  getById: (cid, id) => apiRequest(`${base(cid)}/${id}`),
  create: (cid, data) => apiRequest(`${base(cid)}`, { method: 'POST', body: data }),
  update: (cid, id, data) => apiRequest(`${base(cid)}/${id}`, { method: 'PUT', body: data }),
  submit: (cid, id) => apiRequest(`${base(cid)}/${id}/submit`, { method: 'POST' }),
  approve: (cid, id) => apiRequest(`${base(cid)}/${id}/approve`, { method: 'POST' }),
  reject: (cid, id, reason) => apiRequest(`${base(cid)}/${id}/reject`, { method: 'POST', body: { reason } }),
  getHistory: (cid, id) => apiRequest(`${base(cid)}/${id}/history`),
};

export default broilerShedMaintenanceApi;

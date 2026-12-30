import { apiRequest } from './client.js';

const base = (cid) => `/companies/${cid}/broiler/member-transfers`;

export const broilerMemberTransfersApi = {
  getNextCode: (cid) => apiRequest(`${base(cid)}/next-code`),
  getMemberOptions: (cid, fromBranchId = '') =>
    apiRequest(`${base(cid)}/member-options${fromBranchId ? `?fromBranchId=${encodeURIComponent(fromBranchId)}` : ''}`),
  list: (cid, params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') qs.set(k, String(v));
    }
    const q = qs.toString();
    return apiRequest(`${base(cid)}${q ? `?${q}` : ''}`);
  },
  getById: (cid, id) => apiRequest(`${base(cid)}/${id}`),
  create: (cid, data) => apiRequest(`${base(cid)}`, { method: 'POST', body: data }),
  update: (cid, id, data) => apiRequest(`${base(cid)}/${id}`, { method: 'PUT', body: data }),
  submit: (cid, id) => apiRequest(`${base(cid)}/${id}/submit`, { method: 'PATCH' }),
  approve: (cid, id) => apiRequest(`${base(cid)}/${id}/approve`, { method: 'PATCH' }),
  reject: (cid, id, reason) => apiRequest(`${base(cid)}/${id}/reject`, { method: 'PATCH', body: { reason } }),
  cancel: (cid, id, reason = '') => apiRequest(`${base(cid)}/${id}/cancel`, { method: 'PATCH', body: { reason } }),
  getHistory: (cid, id) => apiRequest(`${base(cid)}/${id}/history`),
};

export default broilerMemberTransfersApi;

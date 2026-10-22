import { apiRequest } from './client.js';

export const groupsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/groups${qs ? `?${qs}` : ''}`);
  },
  getById: (id) => apiRequest(`/groups/${id}`),
  create: (data) => apiRequest('/groups', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/groups/${id}`, { method: 'PATCH', body: data }),
  addMember: (id, companyId) => apiRequest(`/groups/${id}/members`, { method: 'POST', body: { companyId } }),
  removeMember: (id, companyId) => apiRequest(`/groups/${id}/members/${companyId}`, { method: 'DELETE' }),
};

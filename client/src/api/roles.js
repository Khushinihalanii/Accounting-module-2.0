import { apiRequest } from './client.js';

export const rolesApi = {
  list: (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.roleType) query.append('roleType', params.roleType);
    if (params.companyId) query.append('companyId', params.companyId);
    const queryString = query.toString();
    return apiRequest(`/roles${queryString ? `?${queryString}` : ''}`);
  },
  get: (id) => apiRequest(`/roles/${id}`),
  create: (data) => apiRequest('/roles', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/roles/${id}`, { method: 'PATCH', body: data }),
  duplicate: (id, data) => apiRequest(`/roles/${id}/duplicate`, { method: 'POST', body: data }),
  updateStatus: (id, status) => apiRequest(`/roles/${id}/status`, { method: 'PATCH', body: { status } }),
  delete: (id, params = {}) => {
    const query = new URLSearchParams();
    if (params.force) query.append('force', 'true');
    if (params.unassign) query.append('unassign', 'true');
    if (params.reassignToRoleId) query.append('reassignToRoleId', params.reassignToRoleId);
    const queryString = query.toString();
    return apiRequest(`/roles/${id}${queryString ? `?${queryString}` : ''}`, { method: 'DELETE' });
  },
  getUsers: (id) => apiRequest(`/roles/${id}/users`),
  assignUsers: (id, userIds, reason = '') =>
    apiRequest(`/roles/${id}/assign-users`, { method: 'POST', body: { userIds, reason } }),
  getHistory: (id) => apiRequest(`/roles/${id}/history`),
  listAuditLogs: (params = {}) => {
    const query = new URLSearchParams();
    if (params.companyId) query.append('companyId', params.companyId);
    if (params.action) query.append('action', params.action);
    if (params.search) query.append('search', params.search);
    if (params.limit) query.append('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest(`/roles/audit-logs${qs ? `?${qs}` : ''}`);
  },
  getPermissionsRegistry: (companyId) => {
    const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : '';
    return apiRequest(`/roles/permissions-registry${qs}`);
  },
  getTemplates: (companyId) => {
    const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : '';
    return apiRequest(`/roles/templates${qs}`);
  },
};

import { apiRequest } from './client.js';

export const branchGroupsApi = {
  getNextCode: (companyId) => apiRequest(`/companies/${companyId}/branch-groups/next-code`),
  listByCompany: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/branch-groups${qs ? `?${qs}` : ''}`);
  },
  createForCompany: (companyId, data) =>
    apiRequest(`/companies/${companyId}/branch-groups`, { method: 'POST', body: data }),
  getById: (id) => apiRequest(`/branch-groups/${id}`),
  update: (id, data) => apiRequest(`/branch-groups/${id}`, { method: 'PATCH', body: data }),
  delete: (id) => apiRequest(`/branch-groups/${id}`, { method: 'DELETE' }),
  assignBranches: (id, branchIds) =>
    apiRequest(`/branch-groups/${id}/branches`, { method: 'POST', body: { branchIds } }),
  removeBranch: (id, branchId) =>
    apiRequest(`/branch-groups/${id}/branches/${branchId}`, { method: 'DELETE' }),
};

export default branchGroupsApi;

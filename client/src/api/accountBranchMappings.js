import { apiRequest } from './client.js';

export const accountBranchMappingsApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'ALL' && v !== 'All') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/account-branch-mappings${qs}`);
  },

  getById: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings/${id}`);
  },

  createOrUpdate: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings/${id}`, {
      method: 'DELETE',
    });
  },

  getEligibleBranches: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/account-branch-mappings/eligible-branches${qs}`);
  },

  listDivisions: (companyId) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings/divisions`);
  },

  createDivision: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings/divisions`, {
      method: 'POST',
      body: data,
    });
  },

  listZones: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/account-branch-mappings/zones${qs}`);
  },

  createZone: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/account-branch-mappings/zones`, {
      method: 'POST',
      body: data,
    });
  },
};


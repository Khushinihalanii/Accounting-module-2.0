import { apiRequest } from './client.js';

export const locationsApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.locationType) query.append('locationType', params.locationType);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.state) query.append('state', params.state);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const qs = query.toString();
    // The list answer carries its totals next to `data`
    return apiRequest(`/companies/${companyId}/locations${qs ? `?${qs}` : ''}`, { envelope: true });
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/locations/${id}`);
  },

  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/locations/next-code`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/locations`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/locations/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  toggleStatus: (companyId, id, status) => {
    return apiRequest(`/companies/${companyId}/locations/${id}/toggle-status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/locations/${id}`, {
      method: 'DELETE',
    });
  },
};

import { apiRequest } from './client.js';

export const gstConfigurationsApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.taxType) query.append('taxType', params.taxType);
    if (params.applicableFor) query.append('applicableFor', params.applicableFor);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/gst-configurations${qs ? `?${qs}` : ''}`);
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/gst-configurations/${id}`);
  },

  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/gst-configurations/next-code`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/gst-configurations`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/gst-configurations/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  toggleStatus: (companyId, id, status) => {
    return apiRequest(`/companies/${companyId}/gst-configurations/${id}/toggle-status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/gst-configurations/${id}`, {
      method: 'DELETE',
    });
  },
};

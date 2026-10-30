import { apiRequest } from './client.js';

export const costCentresApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.category) query.append('category', params.category);
    if (params.status) query.append('status', params.status);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/cost-centres${qs ? `?${qs}` : ''}`);
  },
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/cost-centres/${id}`);
  },
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/cost-centres`, {
      method: 'POST',
      body: data,
    });
  },
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/cost-centres/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },
  updateStatus: (companyId, id, status) => {
    return apiRequest(`/companies/${companyId}/cost-centres/${id}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/cost-centres/${id}`, {
      method: 'DELETE',
    });
  },
};


import { apiRequest } from './client.js';

export const paymentTermsApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.applicableFor) query.append('applicableFor', params.applicableFor);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);

    const qs = query.toString();
    // The list answer carries its totals next to `data`
    return apiRequest(`/companies/${companyId}/payment-terms${qs ? `?${qs}` : ''}`, { envelope: true });
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/payment-terms/${id}`);
  },

  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/payment-terms/next-code`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/payment-terms`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/payment-terms/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  toggleStatus: (companyId, id, status) => {
    return apiRequest(`/companies/${companyId}/payment-terms/${id}/toggle-status`, {
      method: 'PATCH',
      body: { status },
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/payment-terms/${id}`, {
      method: 'DELETE',
    });
  },
};

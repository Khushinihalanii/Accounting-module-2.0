import { apiRequest } from './client.js';

export const serviceChargesOthersApi = {
  getDashboardStats: (companyId) =>
    apiRequest(`/companies/${companyId}/service-charges-others/dashboard-stats`),

  getNextCode: (companyId, prefix = 'SCO', branchId = null) => {
    const query = new URLSearchParams();
    if (prefix) query.append('prefix', prefix);
    if (branchId) query.append('branchId', branchId);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/service-charges-others/next-code${qs ? `?${qs}` : ''}`);
  },

  listCharges: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/service-charges-others${qs}`);
  },

  getCharge: (companyId, id) =>
    apiRequest(`/companies/${companyId}/service-charges-others/${id}`),

  createCharge: (companyId, data) =>
    apiRequest(`/companies/${companyId}/service-charges-others`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCharge: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/service-charges-others/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteCharge: (companyId, id) =>
    apiRequest(`/companies/${companyId}/service-charges-others/${id}`, {
      method: 'DELETE',
    }),
};

export default serviceChargesOthersApi;


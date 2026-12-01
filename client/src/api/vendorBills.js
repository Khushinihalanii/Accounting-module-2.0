import { apiRequest } from './client.js';

export const vendorBillsApi = {
  getNextNumber: (companyId, branchId = '', date = '') => {
    const query = new URLSearchParams();
    if (branchId) query.append('branch', branchId);
    if (date) query.append('date', date);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/vendor-bills/next-number${qs ? `?${qs}` : ''}`);
  },

  previewTds: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/vendor-bills/preview-tds`, {
      method: 'POST',
      body: data,
    });
  },

  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/vendor-bills${qs ? `?${qs}` : ''}`);
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendor-bills/${id}`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/vendor-bills`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/vendor-bills/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  post: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendor-bills/${id}/post`, {
      method: 'POST',
      body: {},
    });
  },

  cancel: (companyId, id, reason) => {
    return apiRequest(`/companies/${companyId}/vendor-bills/${id}/cancel`, {
      method: 'POST',
      body: { reason },
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendor-bills/${id}`, {
      method: 'DELETE',
    });
  },
};

export default vendorBillsApi;

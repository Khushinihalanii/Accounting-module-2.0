import { apiRequest } from './client.js';

export const receivableInvoicesApi = {
  getNextNumber: (companyId, branchId = '', date = '') => {
    const query = new URLSearchParams();
    if (branchId) query.append('branch', branchId);
    if (date) query.append('date', date);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/receivable-invoices/next-number${qs ? `?${qs}` : ''}`);
  },

  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/receivable-invoices${qs ? `?${qs}` : ''}`);
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  post: (companyId, id, data = {}) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}/post`, {
      method: 'POST',
      body: data,
    });
  },

  cancel: (companyId, id, reason) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}/cancel`, {
      method: 'POST',
      body: { reason },
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}`, {
      method: 'DELETE',
    });
  },
};

export default receivableInvoicesApi;

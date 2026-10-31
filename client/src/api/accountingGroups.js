import { apiRequest } from './client.js';

export const accountingGroupsApi = {
  list: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/accounting-groups${qs ? `?${qs}` : ''}`);
  },

  getTree: (companyId) => {
    return apiRequest(`/companies/${companyId}/accounting-groups?view=tree`);
  },

  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/accounting-groups/next-code`);
  },

  getById: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/accounting-groups/${id}`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/accounting-groups`, {
      method: 'POST',
      body: data,
    });
  },

  createBulk: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/accounting-groups/bulk`, {
      method: 'POST',
      body: data,
    });
  },

  copySingle: (destinationCompanyId, data) => {
    return apiRequest(`/companies/${destinationCompanyId}/accounting-groups/copy-single`, {
      method: 'POST',
      body: data,
    });
  },

  previewCopyMultiple: (destinationCompanyId, data) => {
    return apiRequest(`/companies/${destinationCompanyId}/accounting-groups/copy-preview`, {
      method: 'POST',
      body: data,
    });
  },

  copyMultiple: (destinationCompanyId, data) => {
    return apiRequest(`/companies/${destinationCompanyId}/accounting-groups/copy-multiple`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/accounting-groups/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/accounting-groups/${id}`, {
      method: 'DELETE',
    });
  },
};

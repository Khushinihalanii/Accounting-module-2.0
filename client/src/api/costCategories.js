import { apiRequest } from './client.js';

export const costCategoriesApi = {
  getAllocations: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.categoryId) query.append('categoryId', params.categoryId);
    if (params.centreId) query.append('centreId', params.centreId);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/cost-categories/allocations${qs ? `?${qs}` : ''}`);
  },
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/cost-categories${qs ? `?${qs}` : ''}`);
  },
  getStats: (companyId) => {
    return apiRequest(`/companies/${companyId}/cost-categories/stats`);
  },
  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/cost-categories/next-code`);
  },
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/cost-categories/${id}`);
  },
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/cost-categories`, {
      method: 'POST',
      body: data,
    });
  },
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/cost-categories/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },
  updateStatus: (companyId, id, status) => {
    return apiRequest(`/companies/${companyId}/cost-categories/${id}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/cost-categories/${id}`, {
      method: 'DELETE',
    });
  },
};


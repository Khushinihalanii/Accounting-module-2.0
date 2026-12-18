import { apiRequest } from './client.js';

export const costCentresApi = {
  getAllocations: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.categoryId) query.append('categoryId', params.categoryId);
    if (params.centreId) query.append('centreId', params.centreId);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/cost-centres/allocations${qs ? `?${qs}` : ''}`);
  },
  getBidirectionalReport: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.categoryId) query.append('categoryId', params.categoryId);
    if (params.centreId) query.append('centreId', params.centreId);
    if (params.ledgerId) query.append('ledgerId', params.ledgerId);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/cost-centres/bidirectional-report${qs ? `?${qs}` : ''}`);
  },
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.category) query.append('category', params.category);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.status) query.append('status', params.status);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/cost-centres${qs ? `?${qs}` : ''}`);
  },
  getNextCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/cost-centres/next-code${qs}`);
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


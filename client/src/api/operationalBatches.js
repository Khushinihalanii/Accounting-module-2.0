import { apiRequest } from './client.js';

export const operationalBatchesApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.batchType) query.append('batchType', params.batchType);
    if (params.branchId) query.append('branchId', params.branchId);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/operational-batches${qs ? `?${qs}` : ''}`);
  },
  get: (companyId, id) => apiRequest(`/companies/${companyId}/operational-batches/${id}`),
  getNextCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/operational-batches/next-code${qs}`);
  },
  create: (companyId, data) =>
    apiRequest(`/companies/${companyId}/operational-batches`, { method: 'POST', body: data }),
  update: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/operational-batches/${id}`, { method: 'PUT', body: data }),
  delete: (companyId, id) =>
    apiRequest(`/companies/${companyId}/operational-batches/${id}`, { method: 'DELETE' }),
};

export default operationalBatchesApi;

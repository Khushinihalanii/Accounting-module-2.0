import { apiRequest } from './client.js';

export const serviceOrderRecordsApi = {
  /**
   * List Service Order Records with pagination & filters
   */
  list: (companyId, params = {}) => {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set('page', params.page);
    if (params.limit) searchParams.set('limit', params.limit);
    if (params.status) searchParams.set('status', params.status);
    if (params.branch) searchParams.set('branch', params.branch);
    if (params.vendor) searchParams.set('vendor', params.vendor);
    if (params.search) searchParams.set('search', params.search);
    if (params.startDate) searchParams.set('startDate', params.startDate);
    if (params.endDate) searchParams.set('endDate', params.endDate);

    const qs = searchParams.toString();
    return apiRequest(`/companies/${companyId}/service-order-records${qs ? `?${qs}` : ''}`, { envelope: true });
  },

  /**
   * Get single SOR by ID
   */
  getById: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/service-order-records/${id}`);
  },

  /**
   * Create a new SOR
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/service-order-records`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update draft SOR
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/service-order-records/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Approve an SOR
   */
  approve: (companyId, id, remarks = '') => {
    return apiRequest(`/companies/${companyId}/service-order-records/${id}/approve`, {
      method: 'POST',
      body: { remarks },
    });
  },

  /**
   * Cancel an SOR
   */
  cancel: (companyId, id, cancellationReason = '') => {
    return apiRequest(`/companies/${companyId}/service-order-records/${id}/cancel`, {
      method: 'POST',
      body: { cancellationReason },
    });
  },

  /**
   * Calculate inline taxes and TDS
   */
  calculateTaxes: (data) => {
    return apiRequest(`/service-order-records/calculate-taxes`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Get next sequential SOR number
   */
  getNextNumber: (companyId) => {
    return apiRequest(`/companies/${companyId}/service-order-records/next-number`);
  },
};

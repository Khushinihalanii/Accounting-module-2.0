import { apiRequest } from './client.js';

export const customersApi = {
  /**
   * List customers with search, status filter, customerType, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.customerType) query.append('customerType', params.customerType);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.hierarchyFilter) query.append('hierarchyFilter', params.hierarchyFilter);
    if (params.isMainBuyer !== undefined) query.append('isMainBuyer', params.isMainBuyer);
    if (params.mainBuyerId) query.append('mainBuyerId', params.mainBuyerId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/customers${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single customer by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/customers/${id}`);
  },

  /**
   * Get next available sequential customer code (e.g. CUST-0001)
   */
  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/customers/next-code`);
  },

  /**
   * Create a new customer
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/customers`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing customer
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/customers/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle customer status (Active <-> Inactive)
   */
  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/customers/${id}/status`, {
      method: 'PATCH',
    });
  },

  /**
   * Delete a customer
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/customers/${id}`, {
      method: 'DELETE',
    });
  },

  /**
   * Get full buyer hierarchy (Main buyers with nested sub-buyers and standalone buyers)
   */
  getBuyerHierarchy: (companyId) => {
    return apiRequest(`/companies/${companyId}/customers/buyer-hierarchy`);
  },

  /**
   * Get all sub-buyers mapped under a main buyer with outstanding balances
   */
  getSubBuyers: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/customers/${id}/sub-buyers`);
  },

  /**
   * Get consolidated balance for a main buyer + all its sub-buyers
   */
  getConsolidatedBalance: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/customers/${id}/consolidated-balance`);
  },
};

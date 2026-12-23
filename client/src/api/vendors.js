import { apiRequest } from './client.js';

export const vendorsApi = {
  /**
   * List vendors with search, status filter, vendorType, and pagination
   */
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.vendorType) query.append('vendorType', params.vendorType);
    if (params.partyRole) query.append('partyRole', params.partyRole);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    if (params.sortField) query.append('sortField', params.sortField);
    if (params.sortOrder) query.append('sortOrder', params.sortOrder);

    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/vendors${qs ? `?${qs}` : ''}`);
  },

  /**
   * Fetch a single vendor by ID
   */
  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}`);
  },

  /**
   * Get next available sequential unit-wise Party code (e.g. JAM-PTY-001 or PTY-001)
   */
  getNextCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/vendors/next-code${qs}`);
  },

  /**
   * Create a new vendor
   */
  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/vendors`, {
      method: 'POST',
      body: data,
    });
  },

  /**
   * Update an existing vendor
   */
  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  /**
   * Toggle vendor status (Active <-> Inactive)
   */
  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}/status`, {
      method: 'PATCH',
    });
  },

  /**
   * Delete a vendor
   */
  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/vendors/${id}`, {
      method: 'DELETE',
    });
  },

  // --- Supplier Profile endpoints ---
  getNextAccountingCode: (companyId) => apiRequest(`/companies/${companyId}/vendors/next-accounting-code`),

  getSupplierProfileOptions: (companyId) => apiRequest(`/companies/${companyId}/vendors/supplier-profile-options`),

  getActiveSupplierDropdown: (companyId, search = '') => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return apiRequest(`/companies/${companyId}/vendors/dropdown${qs}`);
  },

  lookupIfsc: (companyId, ifscCode) =>
    apiRequest(`/companies/${companyId}/vendors/ifsc/${encodeURIComponent(String(ifscCode || '').trim().toUpperCase())}`),

  listSupplierProfiles: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.supplierCategory) query.append('supplierCategory', params.supplierCategory);
    if (params.gstRegistrationType) query.append('gstRegistrationType', params.gstRegistrationType);
    if (params.page) query.append('page', String(params.page));
    if (params.limit) query.append('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/vendors/supplier-profiles${qs ? `?${qs}` : ''}`);
  },

  getSupplierProfile: (companyId, id) => apiRequest(`/companies/${companyId}/vendors/supplier-profiles/${id}`),

  createSupplierProfile: (companyId, data) =>
    apiRequest(`/companies/${companyId}/vendors/supplier-profiles`, { method: 'POST', body: data }),

  updateSupplierProfile: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/vendors/supplier-profiles/${id}`, { method: 'PUT', body: data }),

  toggleSupplierStatus: (companyId, id) =>
    apiRequest(`/companies/${companyId}/vendors/supplier-profiles/${id}/status`, { method: 'PATCH' }),
};

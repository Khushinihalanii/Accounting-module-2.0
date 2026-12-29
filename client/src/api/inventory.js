import { apiRequest } from './client.js';

export async function getInventoryMasters(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/inventory/masters${qs}`);
}

export async function calculateInventoryAccountingEntries(companyId, data) {
  return apiRequest(`/companies/${companyId}/inventory/calculate-entries`, {
    method: 'POST',
    body: data,
  });
}

export async function getStockSummaryReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/inventory/stock-summary${qs}`);
}

export const inventoryMastersApi = {
  // Warehouses (Unit-wise: {UNITPREFIX}-WH-001 or WH-001)
  getNextWarehouseCode: (companyId, branchId = null) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest(`/companies/${companyId}/inventory/warehouses/next-code${qs}`);
  },
  getWarehouseFpoOptions: (companyId, opts = null) => {
    const query = new URLSearchParams();
    if (typeof opts === 'string' && opts) {
      query.set('branchId', opts);
    } else if (opts && typeof opts === 'object') {
      if (opts.branchId) query.set('branchId', opts.branchId);
      if (opts.fpoId) query.set('fpoId', opts.fpoId);
    }
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/inventory/warehouses/fpo-options${qs ? `?${qs}` : ''}`);
  },
  listWarehouses: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/inventory/warehouses${qs ? `?${qs}` : ''}`);
  },
  createWarehouse: (companyId, data) =>
    apiRequest(`/companies/${companyId}/inventory/warehouses`, { method: 'POST', body: data }),
  updateWarehouse: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/inventory/warehouses/${id}`, { method: 'PUT', body: data }),
  deleteWarehouse: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/warehouses/${id}`, { method: 'DELETE' }),

  // Stock Items (Common Org-level: ITM-001)
  getNextStockItemCode: (companyId) =>
    apiRequest(`/companies/${companyId}/inventory/stock-items/next-code`),
  listStockItems: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/inventory/stock-items${qs ? `?${qs}` : ''}`);
  },
  getStockItem: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/stock-items/${id}`),
  /** Allowed values of Item Type, Class and Item Group. */
  getStockItemOptions: (companyId) =>
    apiRequest(`/companies/${companyId}/inventory/stock-items/options`),
  createStockItem: (companyId, data) =>
    apiRequest(`/companies/${companyId}/inventory/stock-items`, { method: 'POST', body: data }),
  updateStockItem: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/inventory/stock-items/${id}`, { method: 'PUT', body: data }),
  deleteStockItem: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/stock-items/${id}`, { method: 'DELETE' }),

  // Units of Measurement (Common Org-level: UOM-001)
  getNextUomCode: (companyId) =>
    apiRequest(`/companies/${companyId}/inventory/uoms/next-code`),
  /** Without `page` all units are returned; with it one page and the totals. */
  listUoms: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/inventory/uoms${qs ? `?${qs}` : ''}`);
  },
  /** Allowed UOM types, and which of them can have a standard conversion. */
  getUomOptions: (companyId) =>
    apiRequest(`/companies/${companyId}/inventory/uoms/options`),
  getUom: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/uoms/${id}`),
  createUom: (companyId, data) =>
    apiRequest(`/companies/${companyId}/inventory/uoms`, { method: 'POST', body: data }),
  updateUom: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/inventory/uoms/${id}`, { method: 'PUT', body: data }),
  deleteUom: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/uoms/${id}`, { method: 'DELETE' }),

  // Item Categories (Common Org-level: ICAT-001)
  getNextCategoryCode: (companyId) =>
    apiRequest(`/companies/${companyId}/inventory/categories/next-code`),
  /** Without `page` all categories are returned; with it one page and the totals. */
  listCategories: (companyId, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/${companyId}/inventory/categories${qs ? `?${qs}` : ''}`);
  },
  getCategory: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/categories/${id}`),
  createCategory: (companyId, data) =>
    apiRequest(`/companies/${companyId}/inventory/categories`, { method: 'POST', body: data }),
  updateCategory: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/inventory/categories/${id}`, { method: 'PUT', body: data }),
  deleteCategory: (companyId, id) =>
    apiRequest(`/companies/${companyId}/inventory/categories/${id}`, { method: 'DELETE' }),
};

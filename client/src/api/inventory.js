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

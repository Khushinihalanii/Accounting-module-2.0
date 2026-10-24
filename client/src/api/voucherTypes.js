import { apiRequest } from './client.js';

export async function listVoucherTypes(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/voucher-types${qs}`);
}

export async function getVoucherType(companyId, id) {
  return apiRequest(`/companies/${companyId}/voucher-types/${id}`);
}

export async function createVoucherType(companyId, data) {
  return apiRequest(`/companies/${companyId}/voucher-types`, {
    method: 'POST',
    body: data,
  });
}

export async function updateVoucherType(companyId, id, data) {
  return apiRequest(`/companies/${companyId}/voucher-types/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export async function deleteVoucherType(companyId, id) {
  return apiRequest(`/companies/${companyId}/voucher-types/${id}`, {
    method: 'DELETE',
  });
}

export async function getVoucherTypeStats(companyId) {
  return apiRequest(`/companies/${companyId}/voucher-types/stats`);
}

export async function initializePredefinedVoucherTypes(companyId) {
  return apiRequest(`/companies/${companyId}/voucher-types/initialize`, {
    method: 'POST',
  });
}

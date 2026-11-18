import { apiRequest } from './client.js';

export async function listInventoryVouchers(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/inventory-vouchers${qs}`);
}

export async function getInventoryVoucher(companyId, id) {
  return apiRequest(`/companies/${companyId}/inventory-vouchers/${id}`);
}

export async function getNextInventoryVoucherNumber(companyId, voucherType, date) {
  const query = new URLSearchParams();
  if (voucherType) query.append('voucherType', voucherType);
  if (date) query.append('date', date);
  return apiRequest(`/companies/${companyId}/inventory-vouchers/next-number?${query.toString()}`);
}

export async function createInventoryVoucher(companyId, data) {
  return apiRequest(`/companies/${companyId}/inventory-vouchers`, {
    method: 'POST',
    body: data,
  });
}

export async function postInventoryVoucher(companyId, id) {
  return apiRequest(`/companies/${companyId}/inventory-vouchers/${id}/post`, {
    method: 'POST',
  });
}

export async function cancelInventoryVoucher(companyId, id, reason) {
  return apiRequest(`/companies/${companyId}/inventory-vouchers/${id}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}

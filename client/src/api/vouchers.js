import { apiRequest } from './client.js';

export async function listVouchers(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/vouchers${qs}`);
}

export async function getDayBook(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/day-book${qs}`);
}

export async function getVoucher(companyId, id) {
  return apiRequest(`/companies/${companyId}/vouchers/${id}`);
}

export async function getNextVoucherNumber(companyId, voucherTypeId, date) {
  const query = new URLSearchParams();
  if (voucherTypeId) query.append('voucherTypeId', voucherTypeId);
  if (date) query.append('date', date);
  return apiRequest(`/companies/${companyId}/vouchers/next-number?${query.toString()}`);
}

export async function createVoucher(companyId, data) {
  return apiRequest(`/companies/${companyId}/vouchers`, {
    method: 'POST',
    body: data,
  });
}

export async function updateVoucher(companyId, id, data) {
  return apiRequest(`/companies/${companyId}/vouchers/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export async function postVoucher(companyId, id) {
  return apiRequest(`/companies/${companyId}/vouchers/${id}/post`, {
    method: 'POST',
  });
}

export async function cancelVoucher(companyId, id, reason) {
  return apiRequest(`/companies/${companyId}/vouchers/${id}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}

export async function deleteVoucher(companyId, id) {
  return apiRequest(`/companies/${companyId}/vouchers/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteDraftVoucher(companyId, id) {
  return apiRequest(`/companies/${companyId}/vouchers/${id}`, {
    method: 'DELETE',
  });
}

import { apiRequest } from './client.js';

export async function getLinkRegister(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/voucher-links/register${qs}`);
}

export async function getUnlinkedCandidates(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/voucher-links/candidates${qs}`);
}

export async function manualLinkVouchers(companyId, data) {
  return apiRequest(`/companies/${companyId}/voucher-links/link`, {
    method: 'POST',
    body: data,
  });
}

export async function unlinkVouchers(companyId, linkId, reason) {
  return apiRequest(`/companies/${companyId}/voucher-links/unlink/${linkId}`, {
    method: 'POST',
    body: { reason },
  });
}

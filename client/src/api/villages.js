import { apiRequest } from './client.js';

export function getVillageLookups() {
  return apiRequest('/villages/lookups');
}

export function getNextVillageCode() {
  return apiRequest('/villages/next-code');
}

export function getVillages(params = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.fpoId) qs.set('fpoId', params.fpoId);
  if (params.branchId) qs.set('branchId', params.branchId);
  if (params.state) qs.set('state', params.state);
  if (params.district) qs.set('district', params.district);
  if (params.tehsil) qs.set('tehsil', params.tehsil);
  if (params.status) qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const queryString = qs.toString();
  return apiRequest(`/villages${queryString ? `?${queryString}` : ''}`);
}

export function getVillageById(id) {
  return apiRequest(`/villages/${id}`);
}

export function getVillageHistory(id) {
  return apiRequest(`/villages/${id}/history`);
}

export function createVillage(payload) {
  return apiRequest('/villages', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateVillage(id, payload) {
  return apiRequest(`/villages/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteVillage(id) {
  return apiRequest(`/villages/${id}`, { method: 'DELETE' });
}

export function updateVillageStatus(id, status, remarks = '') {
  return apiRequest(`/villages/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, remarks }),
  });
}

export function validateVillageImport(rows) {
  return apiRequest('/villages/import/validate', {
    method: 'POST',
    body: JSON.stringify({ rows }),
  });
}

export function commitVillageImport(rows) {
  return apiRequest('/villages/import/commit', {
    method: 'POST',
    body: JSON.stringify({ rows }),
  });
}

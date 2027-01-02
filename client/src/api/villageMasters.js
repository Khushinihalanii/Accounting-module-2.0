import { apiRequest } from './client.js';

export function getVillageMasterLookups() {
  return apiRequest('/village-masters/lookups');
}

export function getNextVillageMasterCode() {
  return apiRequest('/village-masters/next-code');
}

export function getVillageMasters(params = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.fpoId) qs.set('fpoId', params.fpoId);
  if (params.stateName) qs.set('stateName', params.stateName);
  if (params.district) qs.set('district', params.district);
  if (params.status) qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const queryString = qs.toString();
  return apiRequest(`/village-masters${queryString ? `?${queryString}` : ''}`);
}

export function getVillageMasterById(id) {
  return apiRequest(`/village-masters/${id}`);
}

export function createVillageMaster(payload) {
  return apiRequest('/village-masters', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateVillageMaster(id, payload) {
  return apiRequest(`/village-masters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteVillageMaster(id) {
  return apiRequest(`/village-masters/${id}`, { method: 'DELETE' });
}

export function updateVillageMasterStatus(id, status) {
  return apiRequest(`/village-masters/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

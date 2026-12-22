import { apiRequest } from './client.js';

export function getFpoBranchMappingLookups(companyId = '') {
  const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : '';
  return apiRequest(`/fpo-branch-mappings/lookups${qs}`);
}

export function getFpoBranchMappings(params = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.fpoId) qs.set('fpoId', params.fpoId);
  if (params.companyId) qs.set('companyId', params.companyId);
  if (params.branchId) qs.set('branchId', params.branchId);
  if (params.status) qs.set('status', params.status);
  if (params.isPrimary !== undefined && params.isPrimary !== '') {
    qs.set('isPrimary', String(params.isPrimary));
  }
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const queryString = qs.toString();
  return apiRequest(`/fpo-branch-mappings${queryString ? `?${queryString}` : ''}`);
}

export function getFpoBranchMappingById(id) {
  return apiRequest(`/fpo-branch-mappings/${id}`);
}

export function getFpoBranchMappingHistory(params = {}) {
  const qs = new URLSearchParams();
  if (params.fpoId) qs.set('fpoId', params.fpoId);
  if (params.branchId) qs.set('branchId', params.branchId);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const queryString = qs.toString();
  return apiRequest(`/fpo-branch-mappings/history${queryString ? `?${queryString}` : ''}`);
}

export function createFpoBranchMapping(payload) {
  return apiRequest('/fpo-branch-mappings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateFpoBranchMapping(id, payload) {
  return apiRequest(`/fpo-branch-mappings/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function setPrimaryFpoBranchMapping(id) {
  return apiRequest(`/fpo-branch-mappings/${id}/set-primary`, {
    method: 'PATCH',
  });
}

export function disableFpoBranchMapping(id, payload = {}) {
  return apiRequest(`/fpo-branch-mappings/${id}/disable`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

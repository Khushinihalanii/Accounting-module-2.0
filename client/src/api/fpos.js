import { apiRequest, resolveApiBaseUrl } from './client.js';

const API_BASE_URL = resolveApiBaseUrl();

export function getFpoConfig() {
  return apiRequest('/fpos/config');
}

export function getNextFpoCode() {
  return apiRequest('/fpos/next-code');
}

export function getFpos(params = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.status) qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.companyId) qs.set('companyId', params.companyId);
  const queryString = qs.toString();
  return apiRequest(`/fpos${queryString ? `?${queryString}` : ''}`);
}

/** All active FPOs a company can use for a branch (its own and central ones), across every page. */
export async function getSelectableFpos(companyId) {
  const fpos = [];
  let page = 1;
  let totalPages = 1;
  do {
    const data = await getFpos({ companyId, status: 'active', page, limit: 100 });
    fpos.push(...(data?.fpos || []));
    totalPages = data?.pagination?.totalPages || 1;
    page += 1;
  } while (page <= totalPages);
  return fpos;
}

export function getFpoById(id) {
  return apiRequest(`/fpos/${id}`);
}

export function createFpo(payload) {
  return apiRequest('/fpos', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateFpo(id, payload) {
  return apiRequest(`/fpos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteFpo(id) {
  return apiRequest(`/fpos/${id}`, { method: 'DELETE' });
}

export function updateFpoStatus(id, status) {
  return apiRequest(`/fpos/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function uploadFpoLogo(file) {
  const formData = new FormData();
  formData.append('logo', file);

  const token = localStorage.getItem('fids_token');
  const activeCompanyId = localStorage.getItem('fids_active_company');
  const activeRoleContext = localStorage.getItem('fids_active_role_context');

  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (activeCompanyId) headers['X-Company-Id'] = activeCompanyId;
  if (activeRoleContext) headers['X-Active-Role-Context'] = activeRoleContext;

  const response = await fetch(`${API_BASE_URL}/fpos/logo`, {
    method: 'POST',
    headers,
    body: formData,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.error?.message || payload?.message || 'Logo upload failed.';
    const err = new Error(message);
    err.code = payload?.error?.code || `HTTP_${response.status}`;
    err.status = response.status;
    throw err;
  }

  return payload?.data || payload;
}

export async function fetchFpoLogoObjectUrl(logoUrl, signal) {
  if (!logoUrl) return '';
  if (logoUrl.startsWith('blob:') || logoUrl.startsWith('data:')) return logoUrl;

  const normalizedPath = logoUrl.startsWith('/api/')
    ? `${API_BASE_URL}${logoUrl.slice(4)}`
    : logoUrl.startsWith('/')
      ? `${API_BASE_URL}${logoUrl}`
      : `${API_BASE_URL}/${logoUrl}`;

  const token = localStorage.getItem('fids_token');
  const activeCompanyId = localStorage.getItem('fids_active_company');
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (activeCompanyId) headers['X-Company-Id'] = activeCompanyId;

  const response = await fetch(normalizedPath, { headers, signal });
  if (!response.ok) {
    throw new Error('Unable to load FPO logo');
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

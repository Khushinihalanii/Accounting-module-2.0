const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export class ApiError extends Error {
  constructor(message, code = 'API_ERROR', status = 500, details = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const token = localStorage.getItem('fids_token');
  const activeCompanyId = localStorage.getItem('fids_active_company_id');
  const activeBranchId = localStorage.getItem('fids_active_branch_id');

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
    ...(activeBranchId && activeBranchId !== 'all' ? { 'X-Branch-Id': activeBranchId } : {}),
    ...(options.headers || {}),
  };

  const config = {
    ...options,
    headers,
    credentials: 'include',
  };

  if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
    config.body = JSON.stringify(config.body);
  }

  let response;
  try {
    response = await fetch(url, config);
  } catch (netErr) {
    throw new ApiError(
      'Network error: Failed to connect to FIDS ERP server. Please ensure the backend is running.',
      'NETWORK_ERROR',
      0
    );
  }

  // If Vite proxy returns 502/503/504 because backend is momentarily restarting, retry once
  if ((response.status === 502 || response.status === 503 || response.status === 504) && !options._isRetry) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    return apiRequest(endpoint, { ...options, _isRetry: true });
  }

  const contentType = response.headers.get('content-type');
  let data = null;
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const errorPayload = data && data.error ? data.error : {};
    const code = errorPayload.code || 'HTTP_' + response.status;
    let message = errorPayload.message;
    if (!message) {
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        message = 'Backend server is temporarily busy or reconnecting. Please retry in a moment.';
      } else {
        message = response.statusText || 'Request failed';
      }
    }
    const details = errorPayload.details || null;

    if (response.status === 401 || code === 'ACCOUNT_DISABLED') {
      window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { code, message } }));
    }

    throw new ApiError(message, code, response.status, details);
  }

  return data && data.data !== undefined ? data.data : data;
}

import { notify } from '../utils/notificationStore.js';

export function resolveApiBaseUrl() {
  const raw = String(import.meta.env.VITE_API_BASE_URL || '/api').trim().replace(/\/+$/, '');
  if (!raw) return '/api';
  if (/^https?:\/\/[^/]+$/i.test(raw)) {
    return `${raw}/api`;
  }
  return raw;
}

const API_BASE_URL = resolveApiBaseUrl();

export class ApiError extends Error {
  constructor(message, code = 'API_ERROR', status = 500, details = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const RETRYABLE_STATUS_CODES = new Set([502, 503, 504]);
const DB_CONNECTIVITY_ERROR_CODES = new Set([
  'ATLAS_IP_NOT_WHITELISTED',
  'AUTH_FAILED',
  'DNS_RESOLUTION_FAILED',
  'DATABASE_TIMEOUT',
  'CONNECTION_REFUSED',
  'CONNECTION_ERROR',
  'DATABASE_UNAVAILABLE',
  'DB_CONNECTING',
]);
const RETRY_DELAYS = [400, 800, 1500, 2500];
const MAX_RETRIES = 4;

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const token = localStorage.getItem('fids_token');
  const activeCompanyId = localStorage.getItem('fids_active_company_id');
  const activeBranchId = localStorage.getItem('fids_active_branch_id');
  const activeRoleContext = localStorage.getItem('fids_active_role_context');
  const isValidBranchId = Boolean(activeBranchId && /^[a-fA-F0-9]{24}$/.test(activeBranchId));
  const isValidRoleContext =
    activeRoleContext === 'supervisor' || activeRoleContext === 'erp' || activeRoleContext === 'super_admin';
  const retryCount = options._retryCount || 0;

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
    ...(isValidBranchId ? { 'X-Branch-Id': activeBranchId } : {}),
    ...(isValidRoleContext ? { 'X-Active-Role-Context': activeRoleContext } : {}),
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

  const method = String(config.method || 'GET').toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  let response;
  try {
    response = await fetch(url, config);
  } catch (netErr) {
    if (!isMutation && retryCount < MAX_RETRIES) {
      const delay = RETRY_DELAYS[retryCount] || 1500;
      await new Promise((resolve) => setTimeout(resolve, delay));
      return apiRequest(endpoint, { ...options, _retryCount: retryCount + 1 });
    }
    const netMessage = 'Network error: Failed to connect to FIDS ERP server. Please ensure the backend is running.';
    if (isMutation && !options.silent) {
      notify.error(netMessage, {
        title: 'Connection Error',
        dedupeKey: 'network-connection-error',
      });
    }
    throw new ApiError(netMessage, 'NETWORK_ERROR', 0);
  }

  const contentType = response.headers.get('content-type');
  let data = null;
  if (contentType && contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {}
  }

  const parsedError =
    data && data.error ? (typeof data.error === 'object' ? data.error : { message: data.error }) : {};
  const errorCode = parsedError.code || '';
  const isTransientGatewayOrConnecting =
    !isMutation &&
    (errorCode === 'BACKEND_RESTARTING' ||
      errorCode === 'DB_CONNECTING' ||
      (!errorCode && RETRYABLE_STATUS_CODES.has(response.status)));

  // Retry only transient GET/HEAD/OPTIONS proxy/startup blips (never auto-retry mutations)
  const maxAllowedRetries = errorCode === 'DB_CONNECTING' ? 2 : MAX_RETRIES;
  if (RETRYABLE_STATUS_CODES.has(response.status) && isTransientGatewayOrConnecting && retryCount < maxAllowedRetries) {
    const delay = RETRY_DELAYS[retryCount] || 1500;
    await new Promise((resolve) => setTimeout(resolve, delay));
    return apiRequest(endpoint, { ...options, _retryCount: retryCount + 1 });
  }

  if (!response.ok) {
    const errorPayload = parsedError;
    const code = errorPayload.code || 'HTTP_' + response.status;
    let message = errorPayload.message;

    // Normalize any raw proxy or Bad Gateway errors into a clean, understandable message
    if (!message || message === 'Bad Gateway' || message.includes('Bad Gateway') || message.includes('ECONNREFUSED')) {
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        message = 'Backend server is momentarily busy or reconnecting. Please retry in a moment.';
      } else {
        message = response.statusText || 'Request failed';
      }
    }
    const details = errorPayload.details || null;

    if (response.status === 401 || code === 'ACCOUNT_DISABLED' || code === 'COMPANY_INACTIVE') {
      window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { code, message } }));
    } else if (isMutation && !options.silent) {
      const isDbFailure = DB_CONNECTIVITY_ERROR_CODES.has(code) || response.status === 503;
      notify.error(message, {
        statusCode: response.status,
        ...(isDbFailure ? { dedupeKey: 'db-connectivity-error' } : {}),
        title: isDbFailure
          ? 'Database Connection Error'
          : response.status === 409
            ? 'Duplicate / Conflict'
            : response.status >= 500
              ? 'Server Error'
              : 'Request Failed',
      });
    }

    throw new ApiError(message, code, response.status, details);
  }

  if (options.envelope) return data;
  return data && data.data !== undefined ? data.data : data;
}

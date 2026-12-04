import { apiRequest } from './client.js';

export const authApi = {
  getSetupStatus: () => apiRequest('/auth/setup-status'),
  setupAdmin: (data) => apiRequest('/auth/setup-admin', { method: 'POST', body: data }),
  login: (credentials) => apiRequest('/auth/login', { method: 'POST', body: credentials }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  getMe: () => apiRequest('/auth/me'),
  changePassword: (data) => apiRequest('/auth/change-password', { method: 'POST', body: data }),
};

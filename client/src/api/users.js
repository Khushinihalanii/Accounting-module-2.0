import { apiRequest } from './client.js';

export const usersApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/users${qs ? `?${qs}` : ''}`);
  },
  getById: (id) => apiRequest(`/users/${id}`),
  create: (data) => apiRequest('/users', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/users/${id}`, { method: 'PATCH', body: data }),
  updateStatus: (id, status) => apiRequest(`/users/${id}/status`, { method: 'PATCH', body: { status } }),
  resetPassword: (id, newPassword) =>
    apiRequest(`/users/${id}/reset-password`, { method: 'PATCH', body: { newPassword } }),
};

import { apiRequest } from './client.js';

export const companiesApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies${qs ? `?${qs}` : ''}`);
  },
  getCurrencies: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/companies/currencies${qs ? `?${qs}` : ''}`);
  },
  checkDuplicates: (data) =>
    apiRequest('/companies/check-duplicates', {
      method: 'POST',
      body: data,
      silent: true,
    }),
  sendEmailOtp: (email) =>
    apiRequest('/companies/email-otp/send', {
      method: 'POST',
      body: { email },
    }),
  verifyEmailOtp: (email, otp) =>
    apiRequest('/companies/email-otp/verify', {
      method: 'POST',
      body: { email, otp },
    }),
  getById: (id) => apiRequest(`/companies/${id}`),
  create: (data) => apiRequest('/companies', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/companies/${id}`, { method: 'PATCH', body: data }),
  updateStatus: (id, status) => apiRequest(`/companies/${id}/status`, { method: 'PATCH', body: { status } }),
  getLastEntry: (id) => apiRequest(`/companies/${id}/last-entry`),
};

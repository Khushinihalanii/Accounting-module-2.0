import { apiRequest } from './client.js';

export const systemSettingsApi = {
  getBootstrap: () => apiRequest('/system-settings/bootstrap'),
  getContext: (companyId) => {
    const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : '';
    return apiRequest(`/system-settings/context${qs}`);
  },
  getAdminConfig: () => apiRequest('/system-settings'),
  updateAdminConfig: (data) => apiRequest('/system-settings', { method: 'PATCH', body: data }),
  updateCompanyPolicy: (companyId, data) =>
    apiRequest(`/system-settings/companies/${companyId}`, { method: 'PATCH', body: data }),
};

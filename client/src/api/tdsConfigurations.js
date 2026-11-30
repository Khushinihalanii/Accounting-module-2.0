import { apiRequest } from './client.js';

export const tdsConfigurationsApi = {
  getDashboardStats: (companyId) =>
    apiRequest(`/companies/${companyId}/tds-configurations/dashboard-stats`),

  getNextDocumentNumber: (companyId) =>
    apiRequest(`/companies/${companyId}/tds-configurations/next-document-number`),

  listRules: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/tds-configurations${qs}`);
  },

  getRule: (companyId, id) =>
    apiRequest(`/companies/${companyId}/tds-configurations/${id}`),

  createRule: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateRule: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteRule: (companyId, id) =>
    apiRequest(`/companies/${companyId}/tds-configurations/${id}`, {
      method: 'DELETE',
    }),

  simulateCalculation: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/simulate-calculation`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  calculateAdvanceTds: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/calculate-advance-tds`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  calculateFinalBillTds: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/calculate-final-bill-tds`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getPartyAdvancesWithTds: (companyId, partyId) =>
    apiRequest(`/companies/${companyId}/tds-configurations/parties/${partyId}/advances`),
};

export default tdsConfigurationsApi;

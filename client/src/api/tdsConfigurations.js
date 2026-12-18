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

  getAdvanceSections: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/tds-configurations/advance-sections${qs}`);
  },

  calculateAdvanceTds: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/calculate-advance-tds`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  createAdvancePayment: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/advance-payments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  postAdvancePayment: (companyId, voucherId) =>
    apiRequest(`/companies/${companyId}/tds-configurations/advance-payments/${voucherId}/post`, {
      method: 'POST',
    }),

  listAdvancePayments: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return apiRequest(`/companies/${companyId}/tds-configurations/advance-payments${qs}`);
  },

  getAdvancePaymentDetails: (companyId, voucherId) =>
    apiRequest(`/companies/${companyId}/tds-configurations/advance-payments/${voucherId}`),

  calculateFinalBillTds: (companyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/calculate-final-bill-tds`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getPartyAdvancesWithTds: (companyId, partyId, params = {}) => {
    const qs = params.includeAdjusted ? '?includeAdjusted=true' : '';
    return apiRequest(`/companies/${companyId}/tds-configurations/parties/${partyId}/advances${qs}`);
  },

  linkPartyAdvanceToBills: (companyId, partyId, data) =>
    apiRequest(`/companies/${companyId}/tds-configurations/parties/${partyId}/link-advance`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export default tdsConfigurationsApi;

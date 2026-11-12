import { apiRequest } from './client.js';

export const interestApi = {
  // Rules CRUD
  listRules: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.interestType) query.append('interestType', params.interestType);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/interest/rules${qs ? `?${qs}` : ''}`);
  },

  getRule: (companyId, ruleId) => {
    return apiRequest(`/companies/${companyId}/interest/rules/${ruleId}`);
  },

  createRule: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/interest/rules`, {
      method: 'POST',
      body: data,
    });
  },

  updateRule: (companyId, ruleId, data) => {
    return apiRequest(`/companies/${companyId}/interest/rules/${ruleId}`, {
      method: 'PATCH',
      body: data,
    });
  },

  deleteRule: (companyId, ruleId) => {
    return apiRequest(`/companies/${companyId}/interest/rules/${ruleId}`, {
      method: 'DELETE',
    });
  },

  // Calculation & Reports
  calculateInterest: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.asOfDate) query.append('asOfDate', params.asOfDate);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.interestType) query.append('interestType', params.interestType);
    if (params.partyLedgerId) query.append('partyLedgerId', params.partyLedgerId);
    if (params.financialYear) query.append('financialYear', params.financialYear);
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/interest/calculate${qs ? `?${qs}` : ''}`);
  },

  // Accounting Integration: Post Voucher
  postInterestVoucher: (companyId, payload) => {
    return apiRequest(`/companies/${companyId}/interest/post-voucher`, {
      method: 'POST',
      body: payload,
    });
  },

  // History & Audit
  getPostingsHistory: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.partyLedgerId) query.append('partyLedgerId', params.partyLedgerId);
    if (params.search) query.append('search', params.search);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/interest/history${qs ? `?${qs}` : ''}`);
  },
};


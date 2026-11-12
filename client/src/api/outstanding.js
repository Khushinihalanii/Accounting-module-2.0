import { apiRequest } from './client.js';

export const outstandingApi = {
  // Outstanding Report (Receivables, Payables, or Consolidated)
  getOutstandingReport: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.type) query.append('type', params.type);
    if (params.asOfDate) query.append('asOfDate', params.asOfDate);
    if (params.partyLedgerId) query.append('partyLedgerId', params.partyLedgerId);
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/outstanding${qs ? `?${qs}` : ''}`);
  },

  // Ageing Analysis Matrix
  getAgeingAnalysis: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.type) query.append('type', params.type);
    if (params.asOfDate) query.append('asOfDate', params.asOfDate);
    if (params.partyLedgerId) query.append('partyLedgerId', params.partyLedgerId);
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/outstanding/ageing${qs ? `?${qs}` : ''}`);
  },

  // Credit Limit Utilization Report
  getCreditLimitUtilization: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/outstanding/credit-limits${qs ? `?${qs}` : ''}`);
  },

  // Party-specific Outstanding
  getPartyOutstanding: (companyId, partyId, asOfDate) => {
    const query = new URLSearchParams();
    if (asOfDate) query.append('asOfDate', asOfDate);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/outstanding/parties/${partyId}${qs ? `?${qs}` : ''}`);
  },

  // Check Credit Limit for candidate transaction
  checkCreditLimit: (companyId, partyId, amount, asOfDate) => {
    const query = new URLSearchParams();
    if (amount) query.append('amount', amount);
    if (asOfDate) query.append('asOfDate', asOfDate);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/outstanding/parties/${partyId}/check-limit${qs ? `?${qs}` : ''}`);
  },

  // Credit Limit Overrides Audit Log
  getCreditLimitOverrides: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.ledgerId) query.append('ledgerId', params.ledgerId);
    if (params.search) query.append('search', params.search);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/outstanding/overrides${qs ? `?${qs}` : ''}`);
  },

  // Record an authorized override
  recordCreditLimitOverride: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/outstanding/overrides`, {
      method: 'POST',
      body: data,
    });
  },
};


import { apiRequest } from './client.js';

export const budgetsApi = {
  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.status) query.append('status', params.status);
    if (params.financialYear) query.append('financialYear', params.financialYear);
    if (params.budgetPeriod) query.append('budgetPeriod', params.budgetPeriod);
    if (params.budgetType) query.append('budgetType', params.budgetType);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/budgets${qs ? `?${qs}` : ''}`);
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/budgets/${id}`);
  },

  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/budgets/next-code`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/budgets`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/budgets/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },

  toggleStatus: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/budgets/${id}/toggle-status`, {
      method: 'PATCH',
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/budgets/${id}`, {
      method: 'DELETE',
    });
  },

  getBudgetVsActualReport: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.budgetId) query.append('budgetId', params.budgetId);
    if (params.financialYear) query.append('financialYear', params.financialYear);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.allocationType) query.append('allocationType', params.allocationType);
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/budgets/report/budget-vs-actual${qs ? `?${qs}` : ''}`);
  },

  checkVoucherBudget: (companyId, voucherData) => {
    return apiRequest(`/companies/${companyId}/budgets/check-voucher`, {
      method: 'POST',
      body: voucherData,
    });
  },
};


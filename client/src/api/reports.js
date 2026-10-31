import { apiRequest } from './client.js';

/**
 * Fetch the Balance Sheet report for a company.
 * Supports asOnDate, toDate, date.
 */
export async function getBalanceSheetReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/balance-sheet${qs}`);
}

/**
 * Fetch the Profit & Loss report for a company.
 * Supports fromDate, toDate, date.
 */
export async function getProfitLossReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/profit-loss${qs}`);
}

/**
 * Fetch the Trial Balance report for a company.
 * Supports fromDate, toDate, date.
 */
export async function getTrialBalanceReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/trial-balance${qs}`);
}

/**
 * Fetch the Day Book report for a company.
 * Supports fromDate, toDate, voucherType, status, search, page, limit.
 */
export async function getDayBook(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/day-book${qs}`);
}

/**
 * Fetch the Ledger Report / Statement for a specific ledger.
 * Supports fromDate, toDate, date.
 */
export async function getLedgerReport(companyId, ledgerId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/ledger/${ledgerId}${qs}`);
}

export default {
  getBalanceSheetReport,
  getProfitLossReport,
  getTrialBalanceReport,
  getDayBook,
  getLedgerReport,
};

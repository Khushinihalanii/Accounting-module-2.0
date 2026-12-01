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

/**
 * Fetch the Dashboard Summary for a company.
 * Supports period ('this_month', 'this_quarter', 'this_fy', 'custom'), fromDate, toDate.
 */
export async function getDashboardSummary(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/dashboard-summary${qs}`);
}

/**
 * Fetch the Cash Flow Statement (Direct Method) for a company.
 * Supports fromDate, toDate, date.
 */
export async function getCashFlowReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/cash-flow${qs}`);
}

/**
 * Fetch the GST Summary & Return Reports for a company.
 * Supports fromDate, toDate, date.
 */
export async function getGstReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/gst-summary${qs}`);
}

/**
 * Fetch Consolidated & Detailed Ageing Report (Payable / Receivable)
 */
export async function getAgeingReport(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      if (Array.isArray(v)) {
        query.append(k, v.join(','));
      } else {
        query.append(k, v);
      }
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/ageing${qs}`);
}

export default {
  getDashboardSummary,
  getBalanceSheetReport,
  getProfitLossReport,
  getTrialBalanceReport,
  getDayBook,
  getLedgerReport,
  getCashFlowReport,
  getGstReport,
  getAgeingReport,
};

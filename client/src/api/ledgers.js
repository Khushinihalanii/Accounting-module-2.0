import { apiRequest } from './client.js';

export async function listLedgers(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/ledgers${qs}`);
}

export async function getLedger(companyId, id) {
  return apiRequest(`/companies/${companyId}/ledgers/${id}`);
}

export async function getNextLedgerCode(companyId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/ledgers/next-code${qs}`);
}

export async function createLedger(companyId, data) {
  return apiRequest(`/companies/${companyId}/ledgers`, {
    method: 'POST',
    body: data,
  });
}

export async function createMultipleLedgers(companyId, data) {
  return apiRequest(`/companies/${companyId}/ledgers/bulk`, {
    method: 'POST',
    body: data,
  });
}

export async function updateLedger(companyId, id, data) {
  return apiRequest(`/companies/${companyId}/ledgers/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export async function deleteLedger(companyId, id) {
  return apiRequest(`/companies/${companyId}/ledgers/${id}`, {
    method: 'DELETE',
  });
}

export async function getLedgerStats(companyId) {
  return apiRequest(`/companies/${companyId}/ledgers/stats`);
}

export async function getChartOfAccounts(companyId) {
  return apiRequest(`/companies/${companyId}/ledgers/chart-of-accounts`);
}

export async function previewImportLedgers(companyId, rows) {
  return apiRequest(`/companies/${companyId}/ledgers/import-preview`, {
    method: 'POST',
    body: { rows },
  });
}

export async function executeImportLedgers(companyId, previewResult, options = {}) {
  return apiRequest(`/companies/${companyId}/ledgers/import`, {
    method: 'POST',
    body: { previewResult, options },
  });
}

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

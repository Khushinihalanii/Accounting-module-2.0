import { apiRequest } from './client.js';

export const bankingApi = {
  // 1. Bank Accounts Master
  getBankAccounts: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.includeInactive !== undefined) query.append('includeInactive', params.includeInactive);
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/accounts${qs ? `?${qs}` : ''}`);
  },

  createBankAccount: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/accounts`, {
      method: 'POST',
      body: data,
    });
  },

  updateBankAccount: (companyId, ledgerId, data) => {
    return apiRequest(`/companies/${companyId}/banking/accounts/${ledgerId}`, {
      method: 'PUT',
      body: data,
    });
  },

  // 2. Bank Reconciliation (BRS)
  getBankReconciliation: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.bankLedgerId) query.append('bankLedgerId', params.bankLedgerId);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/reconciliation${qs ? `?${qs}` : ''}`);
  },

  reconcileTransactions: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/reconciliation/reconcile`, {
      method: 'POST',
      body: data,
    });
  },

  unmatchTransaction: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/reconciliation/unmatch`, {
      method: 'POST',
      body: data,
    });
  },

  autoMatch: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/reconciliation/auto-match`, {
      method: 'POST',
      body: data,
    });
  },

  // 3. Bank Statement Import & Matching
  parseStatementPreview: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/statements/parse-preview`, {
      method: 'POST',
      body: data,
    });
  },

  validateStatementRows: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/statements/validate`, {
      method: 'POST',
      body: data,
    });
  },

  importBankStatement: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/statements/import`, {
      method: 'POST',
      body: data,
    });
  },

  getBankStatements: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.bankLedgerId) query.append('bankLedgerId', params.bankLedgerId);
    if (params.search) query.append('search', params.search);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/statements${qs ? `?${qs}` : ''}`);
  },

  getBankStatementEntries: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.statementId) query.append('statementId', params.statementId);
    if (params.bankLedgerId) query.append('bankLedgerId', params.bankLedgerId);
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/statements/entries${qs ? `?${qs}` : ''}`);
  },

  getCandidateVouchers: (companyId, entryId) => {
    return apiRequest(`/companies/${companyId}/banking/statements/entries/${entryId}/candidate-vouchers`);
  },

  manualMatchStatementEntry: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/banking/statements/manual-match`, {
      method: 'POST',
      body: data,
    });
  },

  unmatchStatementEntry: (companyId, entryId, data = {}) => {
    return apiRequest(`/companies/${companyId}/banking/statements/entries/${entryId}/unmatch`, {
      method: 'POST',
      body: data,
    });
  },

  deleteBankStatement: (companyId, statementId) => {
    return apiRequest(`/companies/${companyId}/banking/statements/${statementId}`, {
      method: 'DELETE',
    });
  },

  // 4. Reports & Books
  getBrsReport: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.bankLedgerId) query.append('bankLedgerId', params.bankLedgerId);
    if (params.asOfDate) query.append('asOfDate', params.asOfDate);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/reports/brs${qs ? `?${qs}` : ''}`);
  },

  getBankBook: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.ledgerId) query.append('ledgerId', params.ledgerId);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.search) query.append('search', params.search);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.branch) query.append('branch', params.branch);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/reports/bank-book${qs ? `?${qs}` : ''}`);
  },

  getCashBook: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.ledgerId) query.append('ledgerId', params.ledgerId);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.search) query.append('search', params.search);
    if (params.branchId) query.append('branchId', params.branchId);
    if (params.branch) query.append('branch', params.branch);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/reports/cash-book${qs ? `?${qs}` : ''}`);
  },

  // 5. Audit Trail
  getAuditTrail: (companyId, params = {}) => {
    const query = new URLSearchParams();
    if (params.bankLedgerId) query.append('bankLedgerId', params.bankLedgerId);
    if (params.page) query.append('page', params.page);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/banking/audit-trail${qs ? `?${qs}` : ''}`);
  },
};


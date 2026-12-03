import { apiRequest, ApiError } from './client.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

async function fetchPdfBlob(companyId, id, disposition = 'attachment') {
  const token = localStorage.getItem('fids_token');
  const activeCompanyId = companyId || localStorage.getItem('fids_active_company_id') || '';
  const activeBranchId = localStorage.getItem('fids_active_branch_id');
  const isValidBranchId = Boolean(activeBranchId && /^[a-fA-F0-9]{24}$/.test(activeBranchId));
  const url = `${API_BASE_URL}/companies/${activeCompanyId}/receivable-invoices/${id}/pdf?disposition=${encodeURIComponent(disposition)}`;

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
      ...(isValidBranchId ? { 'X-Branch-Id': activeBranchId } : {}),
    },
  });

  if (!res.ok) {
    let msg = `Failed to generate invoice PDF (HTTP ${res.status})`;
    try {
      const json = await res.json();
      msg = json?.error?.message || json?.message || msg;
    } catch {}
    throw new ApiError(msg, 'PDF_GENERATION_FAILED', res.status);
  }

  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  return {
    blob,
    fileName: match?.[1] || `Invoice_${id}.pdf`,
  };
}

export const receivableInvoicesApi = {
  getNextNumber: (companyId, branchId = '', date = '') => {
    const query = new URLSearchParams();
    if (branchId) query.append('branch', branchId);
    if (date) query.append('date', date);
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/receivable-invoices/next-number${qs ? `?${qs}` : ''}`);
  },

  list: (companyId, params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, v);
      }
    });
    const qs = query.toString();
    return apiRequest(`/companies/${companyId}/receivable-invoices${qs ? `?${qs}` : ''}`);
  },

  get: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  post: (companyId, id, data = {}) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}/post`, {
      method: 'POST',
      body: data,
    });
  },

  cancel: (companyId, id, reason) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}/cancel`, {
      method: 'POST',
      body: { reason },
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/receivable-invoices/${id}`, {
      method: 'DELETE',
    });
  },

  fetchPdfBlob,

  previewPdf: async (companyId, id) => {
    const { blob } = await fetchPdfBlob(companyId, id, 'inline');
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return url;
  },

  downloadPdf: async (companyId, id, invoiceNumber = '') => {
    const { blob, fileName } = await fetchPdfBlob(companyId, id, 'attachment');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = invoiceNumber ? `Invoice_${String(invoiceNumber).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf` : fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  },

  printPdf: async (companyId, id) => {
    const { blob } = await fetchPdfBlob(companyId, id, 'inline');
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    };
  },
};

export default receivableInvoicesApi;

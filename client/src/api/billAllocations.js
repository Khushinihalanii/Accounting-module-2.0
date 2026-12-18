import { apiRequest } from './client.js';

export const billAllocationsApi = {
  /**
   * Preview next auto-generated Allocation Document Number
   */
  getNextDocumentNumber: (companyId) => {
    return apiRequest(`/companies/${companyId}/bill-allocations/next-document-number`);
  },

  /**
   * Fetch open bills and unadjusted advances for a party
   */
  getPartyBills: (companyId, partyId, params = {}) => {
    const qs = params.asOfDate ? `?asOfDate=${encodeURIComponent(params.asOfDate)}` : '';
    return apiRequest(`/companies/${companyId}/bill-allocations/parties/${partyId}/bills${qs}`);
  },

  /**
   * Toggle payment hold on a voucher / bill
   */
  togglePaymentHold: (companyId, voucherId, data) => {
    return apiRequest(`/companies/${companyId}/bill-allocations/vouchers/${voucherId}/hold`, {
      method: 'POST',
      body: data, // { isHold: boolean, reason: string }
    });
  },

  /**
   * Execute manual multi-bill allocation
   */
  allocate: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/bill-allocations/allocate`, {
      method: 'POST',
      body: data, // { partyId, allocations, advanceAdjustments, remarks }
    });
  },

  /**
   * Revert a previous manual allocation batch
   */
  revert: (companyId, allocationId, data = {}) => {
    return apiRequest(`/companies/${companyId}/bill-allocations/${allocationId}/revert`, {
      method: 'POST',
      body: data, // { reason: string }
    });
  },

  /**
   * Fetch manual allocation history for a party
   */
  getHistory: (companyId, partyId) => {
    return apiRequest(`/companies/${companyId}/bill-allocations/parties/${partyId}/history`);
  },
};

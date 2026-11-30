import { apiRequest } from './client.js';

export const contactsApi = {
  list: (companyId, params = {}) => {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set('page', params.page);
    if (params.limit) searchParams.set('limit', params.limit);
    if (params.search) searchParams.set('search', params.search);
    if (params.status) searchParams.set('status', params.status);
    if (params.branch) searchParams.set('branch', params.branch);
    if (params.linkedParty) searchParams.set('linkedParty', params.linkedParty);
    if (params.linkedPartyType) searchParams.set('linkedPartyType', params.linkedPartyType);

    const qs = searchParams.toString();
    return apiRequest(`/companies/${companyId}/contacts${qs ? `?${qs}` : ''}`);
  },

  getById: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/contacts/${id}`);
  },

  create: (companyId, data) => {
    return apiRequest(`/companies/${companyId}/contacts`, {
      method: 'POST',
      body: data,
    });
  },

  update: (companyId, id, data) => {
    return apiRequest(`/companies/${companyId}/contacts/${id}`, {
      method: 'PUT',
      body: data,
    });
  },

  delete: (companyId, id) => {
    return apiRequest(`/companies/${companyId}/contacts/${id}`, {
      method: 'DELETE',
    });
  },

  getNextCode: (companyId) => {
    return apiRequest(`/companies/${companyId}/contacts/next-code`);
  },

  getByParty: (companyId, partyId) => {
    return apiRequest(`/companies/${companyId}/contacts/parties/${partyId}`);
  },
};

export default contactsApi;

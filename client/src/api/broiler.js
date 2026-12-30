import { apiRequest } from './client.js';

const base = (cid) => `/companies/${cid}/broiler`;

export const broilerApi = {
  getLookups: (cid) => apiRequest(`${base(cid)}/lookups`),
  lookupIfsc: (cid, code) => apiRequest(`${base(cid)}/ifsc/${encodeURIComponent(String(code || '').trim().toUpperCase())}`),

  listShgs: (cid, q = '') => apiRequest(`${base(cid)}/shgs${q ? `?search=${encodeURIComponent(q)}` : ''}`),
  createShg: (cid, data) => apiRequest(`${base(cid)}/shgs`, { method: 'POST', body: data }),
  updateShg: (cid, id, data) => apiRequest(`${base(cid)}/shgs/${id}`, { method: 'PUT', body: data }),
  toggleShgStatus: (cid, id) => apiRequest(`${base(cid)}/shgs/${id}/status`, { method: 'PATCH' }),

  getNextMemberCode: (cid) => apiRequest(`${base(cid)}/members/next-code`),
  listMembers: (cid, q = '') => apiRequest(`${base(cid)}/members${q ? `?search=${encodeURIComponent(q)}` : ''}`),
  createMember: (cid, data) => apiRequest(`${base(cid)}/members`, { method: 'POST', body: data }),
  updateMember: (cid, id, data) => apiRequest(`${base(cid)}/members/${id}`, { method: 'PUT', body: data }),
  toggleMemberStatus: (cid, id) => apiRequest(`${base(cid)}/members/${id}/status`, { method: 'PATCH' }),

  listMemberSheds: (cid, params = '') => {
    if (typeof params === 'string') return apiRequest(`${base(cid)}/member-sheds${params ? `?search=${encodeURIComponent(params)}` : ''}`);
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.memberId) qs.set('memberId', params.memberId);
    if (params.status) qs.set('status', params.status);
    const q = qs.toString();
    return apiRequest(`${base(cid)}/member-sheds${q ? `?${q}` : ''}`);
  },
  createMemberShed: (cid, data) => apiRequest(`${base(cid)}/member-sheds`, { method: 'POST', body: data }),
  updateMemberShed: (cid, id, data) => apiRequest(`${base(cid)}/member-sheds/${id}`, { method: 'PUT', body: data }),
  toggleMemberShedStatus: (cid, id) => apiRequest(`${base(cid)}/member-sheds/${id}/status`, { method: 'PATCH' }),

  listSupervisorMappings: (cid) => apiRequest(`${base(cid)}/supervisor-mappings`),
  createSupervisorMapping: (cid, data) => apiRequest(`${base(cid)}/supervisor-mappings`, { method: 'POST', body: data }),
  toggleSupervisorMappingStatus: (cid, id) => apiRequest(`${base(cid)}/supervisor-mappings/${id}/status`, { method: 'PATCH' }),

  listAgreements: (cid) => apiRequest(`${base(cid)}/agreements`),
  createAgreement: (cid, data) => apiRequest(`${base(cid)}/agreements`, { method: 'POST', body: data }),
  decideAgreement: (cid, id, action) => apiRequest(`${base(cid)}/agreements/${id}/decision`, { method: 'PATCH', body: { action } }),
};

export default broilerApi;

import { apiRequest } from './client.js';

export const rolesApi = {
  list: () => apiRequest('/roles'),
  create: (data) => apiRequest('/roles', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/roles/${id}`, { method: 'PATCH', body: data }),
};

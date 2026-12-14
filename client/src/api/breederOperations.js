import { apiRequest } from './client.js';

function buildQuery(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.append(key, value);
    }
  });
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export const breederOperationsApi = {
  dailyLogs: {
    getOpeningCounts: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs/opening-counts${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs${buildQuery(params)}`),
    get: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs/${id}`, {
        method: 'PUT',
        body: data,
      }),
    submit: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs/${id}/submit`, {
        method: 'PATCH',
      }),
    approve: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs/${id}/approve`, {
        method: 'PATCH',
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/daily-logs/${id}`, {
        method: 'DELETE',
      }),
  },
  feedDetails: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details${buildQuery(params)}`),
    get: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details`, {
        method: 'POST',
        body: data,
      }),
    createBatch: (companyId, data) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details/batch`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details/${id}`, {
        method: 'PUT',
        body: data,
      }),
    submit: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details/${id}/submit`, {
        method: 'PATCH',
      }),
    approve: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details/${id}/approve`, {
        method: 'PATCH',
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/feed-details/${id}`, {
        method: 'DELETE',
      }),
  },
  eggGradings: {
    listDailyLogOptions: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings/daily-log-options${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings${buildQuery(params)}`),
    get: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings/${id}`, {
        method: 'PUT',
        body: data,
      }),
    submit: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings/${id}/submit`, {
        method: 'PATCH',
      }),
    approve: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings/${id}/approve`, {
        method: 'PATCH',
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/breeder/egg-gradings/${id}`, {
        method: 'DELETE',
      }),
  },
};

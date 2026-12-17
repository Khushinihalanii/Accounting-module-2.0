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

export const breederApi = {
  // Breeder Home Dashboard
  getDashboard: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/breeder/dashboard${buildQuery(params)}`),

  // Reference lookups (Branches, Warehouses, Cost Categories, Ledgers)
  getLookups: (companyId) => apiRequest(`/companies/${companyId}/breeder/lookups`),

  // Singleton Global Breeder Unit (GET & PUT only; no POST create / DELETE)
  getUnitConfig: (companyId) => apiRequest(`/companies/${companyId}/breeder/unit`),
  updateUnitConfig: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/unit`, {
      method: 'PUT',
      body: data,
    }),

  // Breeds
  getNextBreedCode: (companyId) => apiRequest(`/companies/${companyId}/breeder/breeds/next-code`),
  listBreeds: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/breeder/breeds${buildQuery(params)}`),
  getBreed: (companyId, id) => apiRequest(`/companies/${companyId}/breeder/breeds/${id}`),
  createBreed: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/breeds`, {
      method: 'POST',
      body: data,
    }),
  previewBulkImportBreeds: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/breeds/bulk-import/preview`, {
      method: 'POST',
      body: data,
    }),
  bulkImportBreeds: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/breeds/bulk-import`, {
      method: 'POST',
      body: data,
    }),
  updateBreed: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/breeder/breeds/${id}`, {
      method: 'PUT',
      body: data,
    }),
  deleteBreed: (companyId, id) =>
    apiRequest(`/companies/${companyId}/breeder/breeds/${id}`, {
      method: 'DELETE',
    }),

  // Breeder-Breed Standard Curve Master
  getNextBreedStandardCurveCode: (companyId) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves/next-code`),
  listBreedStandardCurves: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves${buildQuery(params)}`),
  getBreedStandardCurve: (companyId, id) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves/${id}`),
  createBreedStandardCurve: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves`, {
      method: 'POST',
      body: data,
    }),
  createBreedStandardCurvesBulk: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves/bulk`, {
      method: 'POST',
      body: data,
    }),
  updateBreedStandardCurve: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves/${id}`, {
      method: 'PUT',
      body: data,
    }),
  deleteBreedStandardCurve: (companyId, id) =>
    apiRequest(`/companies/${companyId}/breeder/breed-standard-curves/${id}`, {
      method: 'DELETE',
    }),

  // Breeder-Shed Master
  getNextShedCode: (companyId) => apiRequest(`/companies/${companyId}/breeder/sheds/next-code`),
  listSheds: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/breeder/sheds${buildQuery(params)}`),
  getShed: (companyId, id) => apiRequest(`/companies/${companyId}/breeder/sheds/${id}`),
  createShed: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/sheds`, {
      method: 'POST',
      body: data,
    }),
  updateShed: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/breeder/sheds/${id}`, {
      method: 'PUT',
      body: data,
    }),
  deactivateShed: (companyId, id) =>
    apiRequest(`/companies/${companyId}/breeder/sheds/${id}/deactivate`, {
      method: 'PATCH',
    }),
  deleteShed: (companyId, id) =>
    apiRequest(`/companies/${companyId}/breeder/sheds/${id}`, {
      method: 'DELETE',
    }),

  // Flocks
  getNextFlockCode: (companyId) => apiRequest(`/companies/${companyId}/breeder/flocks/next-code`),
  listFlocks: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/breeder/flocks${buildQuery(params)}`),
  getFlock: (companyId, id) => apiRequest(`/companies/${companyId}/breeder/flocks/${id}`),
  createFlock: (companyId, data) =>
    apiRequest(`/companies/${companyId}/breeder/flocks`, {
      method: 'POST',
      body: data,
    }),
  updateFlock: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/breeder/flocks/${id}`, {
      method: 'PUT',
      body: data,
    }),
  transitionFlockStage: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/breeder/flocks/${id}/transition-stage`, {
      method: 'PATCH',
      body: data,
    }),
  closeFlock: (companyId, id, data = {}) =>
    apiRequest(`/companies/${companyId}/breeder/flocks/${id}/close`, {
      method: 'PATCH',
      body: data,
    }),
  deleteFlock: (companyId, id) =>
    apiRequest(`/companies/${companyId}/breeder/flocks/${id}`, {
      method: 'DELETE',
    }),
};

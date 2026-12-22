import { apiRequest } from './client.js';

export const HATCHERY_READ_PERMISSIONS = [
  'hatchery.read',
  'hatchery_masters.read',
  'hatchery_inward.read',
  'hatchery_incubation.read',
  'hatchery_candling.read',
  'hatchery_pullout.read',
  'hatchery_vaccination_packing.read',
  'hatchery_maintenance.read',
  'hatchery_reports.read',
];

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

export const hatcheryApi = {
  // Foundation Context & Lookups
  getContext: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/context${buildQuery(params)}`),
  verifyBranchWriteScope: (companyId, data = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/branch-access-check`, {
      method: 'POST',
      body: data,
    }),
  getLookups: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/lookups${buildQuery(params)}`),

  // Hatchery Configuration (Company + Branch)
  listConfigs: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/configs${buildQuery(params)}`),
  getConfig: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/config${buildQuery(params)}`),
  saveConfig: (companyId, data) =>
    apiRequest(`/companies/${companyId}/hatchery/config`, {
      method: 'PUT',
      body: data,
    }),

  // Machine Master (Setter / Hatcher)
  getNextMachineCode: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/machines/next-code${buildQuery(params)}`),
  listMachines: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/machines${buildQuery(params)}`),
  getMachine: (companyId, id) =>
    apiRequest(`/companies/${companyId}/hatchery/machines/${id}`),
  createMachine: (companyId, data) =>
    apiRequest(`/companies/${companyId}/hatchery/machines`, {
      method: 'POST',
      body: data,
    }),
  updateMachine: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/hatchery/machines/${id}`, {
      method: 'PUT',
      body: data,
    }),
  updateMachineStatus: (companyId, id, status) =>
    apiRequest(`/companies/${companyId}/hatchery/machines/${id}/status`, {
      method: 'PATCH',
      body: { status },
    }),
  deleteMachine: (companyId, id) =>
    apiRequest(`/companies/${companyId}/hatchery/machines/${id}`, {
      method: 'DELETE',
    }),

  // Incubation Settings Master
  getNextIncubationSettingCode: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings/next-code${buildQuery(params)}`),
  listIncubationSettings: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings${buildQuery(params)}`),
  getIncubationSetting: (companyId, id) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings/${id}`),
  createIncubationSetting: (companyId, data) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings`, {
      method: 'POST',
      body: data,
    }),
  updateIncubationSetting: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings/${id}`, {
      method: 'PUT',
      body: data,
    }),
  updateIncubationSettingStatus: (companyId, id, status) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings/${id}/status`, {
      method: 'PATCH',
      body: { status },
    }),
  deleteIncubationSetting: (companyId, id) =>
    apiRequest(`/companies/${companyId}/hatchery/incubation-settings/${id}`, {
      method: 'DELETE',
    }),

  // Temporary Inventory Masters
  getNextTestInventoryCode: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters/next-code${buildQuery(params)}`),
  listTestInventoryMasters: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters${buildQuery(params)}`),
  getTestInventoryMaster: (companyId, id) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters/${id}`),
  createTestInventoryMaster: (companyId, data) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters`, {
      method: 'POST',
      body: data,
    }),
  updateTestInventoryMaster: (companyId, id, data) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters/${id}`, {
      method: 'PUT',
      body: data,
    }),
  updateTestInventoryMasterStatus: (companyId, id, status) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters/${id}/status`, {
      method: 'PATCH',
      body: { status },
    }),
  deleteTestInventoryMaster: (companyId, id) =>
    apiRequest(`/companies/${companyId}/hatchery/test-inventory-masters/${id}`, {
      method: 'DELETE',
    }),
};

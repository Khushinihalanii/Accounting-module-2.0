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

export const HATCHERY_OPERATIONS_READ_PERMISSIONS = [
  'hatchery_inward.read',
  'hatchery_incubation.read',
  'hatchery_candling.read',
  'hatchery_pullout.read',
  'hatchery_vaccination_packing.read',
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
  // Foundation Context, Dashboard, Reports & Lookups
  getContext: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/context${buildQuery(params)}`),
  getDashboard: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/dashboard${buildQuery(params)}`),
  getReports: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/hatchery/reports${buildQuery(params)}`),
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

  // Phase 2: Hatching Egg Inward
  eggInwards: {
    getNextCode: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/next-code${buildQuery(params)}`),
    getMasterOptions: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/master-options${buildQuery(params)}`),
    listEligibleDispatches: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/eligible-dispatches${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards${buildQuery(params)}`),
    get: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/${id}`, {
        method: 'PUT',
        body: data,
      }),
    submit: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/${id}/submit`, {
        method: 'PATCH',
      }),
    approve: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/${id}/approve`, {
        method: 'PATCH',
      }),
    reject: (companyId, id, reason = '') =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/${id}/reject`, {
        method: 'PATCH',
        body: { reason },
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-inwards/${id}`, {
        method: 'DELETE',
      }),
  },

  // Phase 3A: Egg Grading & Fumigation
  eggGradings: {
    getNextCode: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings/next-code${buildQuery(params)}`),
    listEligibleInwards: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings/eligible-inwards${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings${buildQuery(params)}`),
    get: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings/${id}`, {
        method: 'PUT',
        body: data,
      }),
    approve: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings/${id}/approve`, {
        method: 'PATCH',
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/egg-gradings/${id}`, {
        method: 'DELETE',
      }),
  },

  fumigations: {
    getNextCode: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/fumigations/next-code${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/fumigations${buildQuery(params)}`),
    get: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/fumigations/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/fumigations`, {
        method: 'POST',
        body: data,
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/fumigations/${id}`, {
        method: 'DELETE',
      }),
  },

  // Phase 3B: Incubation Batch & Lifecycle Operations
  batches: {
    getNextCode: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/batches/next-code${buildQuery(params)}`),
    listEligibleGradings: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/batches/eligible-gradings${buildQuery(params)}`),
    getMachineCapacity: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/batches/machine-capacity${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/batches${buildQuery(params)}`),
    getDetail: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/batches/${id}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/batches`, {
        method: 'POST',
        body: data,
      }),
    transitionLifecycle: (companyId, id, lifecycleStatus, remarks = '') =>
      apiRequest(`/companies/${companyId}/hatchery/batches/${id}/lifecycle`, {
        method: 'PATCH',
        body: { lifecycleStatus, remarks },
      }),
    remove: (companyId, id) =>
      apiRequest(`/companies/${companyId}/hatchery/batches/${id}`, {
        method: 'DELETE',
      }),
  },

  setterLoadings: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/setter-loadings${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/setter-loadings`, {
        method: 'POST',
        body: data,
      }),
  },

  environmentLogs: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/environment-logs${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/environment-logs`, {
        method: 'POST',
        body: data,
      }),
  },

  candlingAudits: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/candling-audits${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/candling-audits`, {
        method: 'POST',
        body: data,
      }),
  },

  hatcherTransfers: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/hatcher-transfers${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/hatcher-transfers`, {
        method: 'POST',
        body: data,
      }),
  },

  pullouts: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/pullouts${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/pullouts`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/hatchery/pullouts/${id}`, {
        method: 'PATCH',
        body: data,
      }),
  },

  vaccinationPackings: {
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/vaccination-packings${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/vaccination-packings`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/hatchery/vaccination-packings/${id}`, {
        method: 'PATCH',
        body: data,
      }),
  },

  docDispatches: {
    getNextCode: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/doc-dispatches/next-code${buildQuery(params)}`),
    list: (companyId, params = {}) =>
      apiRequest(`/companies/${companyId}/hatchery/doc-dispatches${buildQuery(params)}`),
    create: (companyId, data) =>
      apiRequest(`/companies/${companyId}/hatchery/doc-dispatches`, {
        method: 'POST',
        body: data,
      }),
    update: (companyId, id, data) =>
      apiRequest(`/companies/${companyId}/hatchery/doc-dispatches/${id}`, {
        method: 'PATCH',
        body: data,
      }),
  },
};

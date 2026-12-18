import { breederApi } from './breeder.js';
import { breederOperationsApi } from './breederOperations.js';
import { branchesApi } from './branches.js';
import { inventoryMastersApi } from './inventory.js';

/**
 * Isolated Master Integration Service for Breeder Operations.
 * Fetches active Shed and Flock master records from the backend APIs and
 * normalizes field shapes so master API updates only affect this module.
 */

function extractList(response, arrayKey) {
  if (Array.isArray(response)) return response;
  if (response && Array.isArray(response[arrayKey])) return response[arrayKey];
  if (response?.data && Array.isArray(response.data)) return response.data;
  if (response?.data && Array.isArray(response.data[arrayKey])) return response.data[arrayKey];
  return [];
}

export function normalizeShedOption(raw) {
  if (!raw) return null;
  const id = raw.shed_id || raw._id || raw.id;
  if (!id) return null;
  const code = String(raw.shed_code || raw.shedCode || raw.code || '').trim();
  const name = String(raw.shed_name || raw.shedName || raw.name || '').trim();
  return {
    _id: String(id),
    code,
    name: name || code || 'Unnamed Shed',
    shedType: raw.shed_type || raw.shedType || '',
    capacityBirds: Number(raw.max_bird_capacity ?? raw.capacityBirds ?? 0),
    occupiedBirds: Number(raw.occupied_birds ?? raw.occupiedBirds ?? 0),
    availableCapacity: Number(
      raw.available_capacity ??
        raw.availableCapacity ??
        Math.max(0, Number(raw.max_bird_capacity ?? raw.capacityBirds ?? 0) - Number(raw.occupied_birds ?? raw.occupiedBirds ?? 0))
    ),
    status: String(raw.status || 'active').toLowerCase(),
    branchId: raw.branch_id || raw.branch?._id || raw.branch || null,
  };
}

export function normalizeFlockOption(raw) {
  if (!raw) return null;
  const id = raw._id || raw.flock_id || raw.id;
  if (!id) return null;
  const code = String(raw.flockCode || raw.flock_code || raw.code || '').trim();
  const name = String(raw.flockName || raw.flock_name || raw.name || '').trim();
  return {
    _id: String(id),
    code,
    name: name || code || 'Unnamed Flock',
    status: String(raw.status || 'active').toLowerCase(),
    lifecycleStage: raw.lifecycleStage || '',
    openingFemaleCount: Number(raw.openingFemaleCount ?? 0),
    openingMaleCount: Number(raw.openingMaleCount ?? 0),
    liveFemaleCount:
      raw.liveFemaleCount !== undefined && raw.liveFemaleCount !== null ? Number(raw.liveFemaleCount) : null,
    liveMaleCount:
      raw.liveMaleCount !== undefined && raw.liveMaleCount !== null ? Number(raw.liveMaleCount) : null,
    currentSheds: Array.isArray(raw.currentSheds)
      ? raw.currentSheds.map((s) => ({
          shedId: String(s?.shed?._id || s?.shed || s?.shedId || ''),
          femaleCount: Number(s?.femaleCount ?? 0),
          maleCount: Number(s?.maleCount ?? 0),
        }))
      : [],
  };
}

export function formatMasterOptionLabel(item) {
  if (!item) return '';
  const name = String(item.name || '').trim();
  const code = String(item.code || '').trim();
  if (name && code && name !== code) return `${name} (${code})`;
  return name || code || 'Unnamed';
}

export const breederMastersAdapter = {
  async listShedsWithMeta(companyId) {
    try {
      const res = await breederApi.listSheds(companyId);
      const items = extractList(res, 'sheds')
        .map(normalizeShedOption)
        .filter((s) => s && s.status !== 'inactive');
      return { items, apiError: null };
    } catch (err) {
      return {
        items: [],
        apiError: err?.message || 'Unable to load Shed Master records.',
        statusCode: err?.status || null,
      };
    }
  },

  async listFlocksWithMeta(companyId, { shedId = '', branchId = '' } = {}) {
    try {
      const params = { status: 'active' };
      if (shedId) params.shed_id = shedId;
      if (branchId) params.branchId = branchId;
      const res = await breederApi.listFlocks(companyId, params);
      const items = extractList(res, 'flocks')
        .map(normalizeFlockOption)
        .filter((f) => f && f.status === 'active');
      return { items, apiError: null };
    } catch (err) {
      if (shedId) {
        try {
          const opRes = await breederOperationsApi.dailyLogs.listFlockOptions(companyId, { shedId, branchId });
          const items = extractList(opRes, 'flocks')
            .map(normalizeFlockOption)
            .filter((f) => f && f.status === 'active');
          return { items, apiError: null };
        } catch {
          // Fall through to error return
        }
      }
      return {
        items: [],
        apiError: err?.message || 'Unable to load Flock Master records.',
        statusCode: err?.status || null,
      };
    }
  },

  resolveLocalOpeningCounts(shedId, flockList = [], flockId) {
    const flockObj = flockList.find((f) => f._id === flockId);
    if (!flockObj) return { openingFemale: 0, openingMale: 0 };

    const alloc = flockObj.currentSheds?.find((s) => s.shedId === shedId);
    if (alloc) {
      return {
        openingFemale: alloc.femaleCount,
        openingMale: alloc.maleCount,
      };
    }
    return {
      openingFemale: flockObj.liveFemaleCount ?? flockObj.openingFemaleCount ?? 0,
      openingMale: flockObj.liveMaleCount ?? flockObj.openingMaleCount ?? 0,
    };
  },

  async listFeedItemsWithMeta(companyId, branchId = '') {
    try {
      const res = await breederOperationsApi.feedDetails.listMasterOptions(companyId, {
        branchId: branchId || undefined,
      });
      const rawItems = extractList(res, 'feedItems');
      const items = rawItems
        .map((item) => ({
          _id: String(item._id),
          code: String(item.code || '').trim(),
          name: String(item.name || '').trim() || String(item.code || 'Unnamed Item'),
          defaultUnit: item.uom?.symbol || 'Kg',
          categoryName: item.category?.name || '',
          isTestMaster: Boolean(item.isTestMaster),
          isTempOption: false,
        }))
        .filter((i) => Boolean(i._id));

      return { items, source: items.length > 0 ? 'api' : 'empty', apiError: null };
    } catch {
      // Fallback for legacy callers with direct inventory permission
    }

    try {
      const res = await inventoryMastersApi.listStockItems(companyId, { status: 'active' });
      const rawItems = extractList(res, 'items');
      const items = rawItems
        .map((item) => ({
          _id: String(item._id),
          code: String(item.code || '').trim(),
          name: String(item.name || '').trim() || String(item.code || 'Unnamed Item'),
          defaultUnit: item.uom?.symbol || 'Kg',
          categoryName: item.category?.name || '',
          isTempOption: false,
        }))
        .filter((i) => Boolean(i._id));

      return { items, source: items.length > 0 ? 'api' : 'empty', apiError: null };
    } catch (err) {
      return {
        items: [],
        source: 'error',
        apiError: err?.message || 'Unable to load Inventory Feed Items.',
      };
    }
  },

  async listGodownsWithMeta(companyId, branchId = '') {
    try {
      const res = await breederOperationsApi.feedDetails.listMasterOptions(companyId, {
        branchId: branchId || undefined,
      });
      const rawWarehouses = extractList(res, 'godowns');
      const items = rawWarehouses
        .map((w) => ({
          _id: String(w._id),
          code: String(w.code || '').trim(),
          name: String(w.name || '').trim() || String(w.code || 'Unnamed Godown'),
          branchId: w.branch?._id ? String(w.branch._id) : w.branch ? String(w.branch) : null,
          isTestMaster: Boolean(w.isTestMaster),
          isTempOption: false,
        }))
        .filter((w) => Boolean(w._id));

      return { items, source: items.length > 0 ? 'api' : 'empty', apiError: null };
    } catch {
      // Fallback to direct inventory warehouses or breeder lookups
    }

    try {
      const res = await inventoryMastersApi.listWarehouses(companyId, {
        status: 'active',
        ...(branchId ? { branchId } : {}),
      });
      const rawWarehouses = extractList(res, 'warehouses');
      const items = rawWarehouses
        .map((w) => ({
          _id: String(w._id),
          code: String(w.code || '').trim(),
          name: String(w.name || '').trim() || String(w.code || 'Unnamed Godown'),
          branchId: w.branch?._id ? String(w.branch._id) : w.branch ? String(w.branch) : null,
          isTempOption: false,
        }))
        .filter((w) => Boolean(w._id));

      if (items.length > 0) {
        return { items, source: 'api', apiError: null };
      }
    } catch {
      // Fallback to Breeder lookups endpoint
    }

    try {
      const lookupRes = await breederApi.getLookups(companyId);
      const rawWarehouses = Array.isArray(lookupRes?.warehouses) ? lookupRes.warehouses : [];
      const items = rawWarehouses
        .filter((w) => !branchId || !w.branch || String(w.branch) === String(branchId))
        .map((w) => ({
          _id: String(w._id),
          code: String(w.code || '').trim(),
          name: String(w.name || '').trim() || String(w.code || 'Unnamed Godown'),
          branchId: w.branch ? String(w.branch) : null,
          isTempOption: false,
        }))
        .filter((w) => Boolean(w._id));

      return { items, source: items.length > 0 ? 'api' : 'empty', apiError: null };
    } catch (err) {
      return {
        items: [],
        source: 'error',
        apiError: err?.message || 'Unable to load Inventory Godowns / Warehouses.',
      };
    }
  },

  async listMedicineItemsWithMeta(companyId) {
    try {
      const res = await breederOperationsApi.vaccinations.listMedicineOptions(companyId);
      const rawItems = extractList(res, 'medicineItems');
      const items = rawItems
        .map((item) => ({
          _id: String(item._id),
          code: String(item.code || '').trim(),
          name: String(item.name || '').trim() || String(item.code || 'Unnamed Medicine'),
          uomSymbol: item.uomSymbol || item.uom?.symbol || item.uom?.name || '',
          hasConfiguredUom: Boolean(
            item.hasConfiguredUom ?? (item.uom && item.uom.status !== 'inactive' && (item.uom.symbol || item.uom.name))
          ),
          categoryName: item.category?.name || '',
          isTestMaster: Boolean(item.isTestMaster),
          isTempOption: false,
        }))
        .filter((i) => Boolean(i._id));

      return { items, source: items.length > 0 ? 'api' : 'empty', apiError: null };
    } catch {
      // Fallback for direct inventory access
    }

    try {
      const res = await inventoryMastersApi.listStockItems(companyId, { status: 'active' });
      const rawItems = extractList(res, 'items');
      const items = rawItems
        .map((item) => ({
          _id: String(item._id),
          code: String(item.code || '').trim(),
          name: String(item.name || '').trim() || String(item.code || 'Unnamed Medicine'),
          uomSymbol: item.uom?.symbol || item.uom?.name || '',
          hasConfiguredUom: Boolean(item.uom && item.uom.status !== 'inactive' && (item.uom.symbol || item.uom.name)),
          categoryName: item.category?.name || '',
          isTempOption: false,
        }))
        .filter((i) => Boolean(i._id));

      return { items, source: items.length > 0 ? 'api' : 'empty', apiError: null };
    } catch (err) {
      return {
        items: [],
        source: 'error',
        apiError: err?.message || 'Unable to load Inventory Medicine / Vaccine Items.',
      };
    }
  },

  async listBranchesWithMeta(companyId) {
    try {
      const res = await branchesApi.listByCompany(companyId, { status: 'active' });
      const rawBranches = extractList(res, 'branches');
      const items = rawBranches
        .map((b) => ({
          _id: String(b._id),
          code: String(b.code || '').trim(),
          name: String(b.name || '').trim() || String(b.code || 'Unnamed Branch'),
          status: String(b.status || 'active').toLowerCase(),
        }))
        .filter((b) => Boolean(b._id) && b.status !== 'inactive');

      if (items.length > 0) {
        return { items, apiError: null };
      }
    } catch {
      // Fallback to Breeder lookups endpoint if user lacks direct accounting branch permission
    }

    try {
      const lookupRes = await breederApi.getLookups(companyId);
      const rawBranches = Array.isArray(lookupRes?.branches) ? lookupRes.branches : [];
      const items = rawBranches
        .map((b) => ({
          _id: String(b._id),
          code: String(b.code || '').trim(),
          name: String(b.name || '').trim() || String(b.code || 'Unnamed Branch'),
          status: String(b.status || 'active').toLowerCase(),
        }))
        .filter((b) => Boolean(b._id) && b.status !== 'inactive');
      return { items, apiError: null };
    } catch (err) {
      return {
        items: [],
        apiError: err?.message || 'Unable to load Branch Master records.',
      };
    }
  },
};

import mongoose from 'mongoose';
import BreederTestInventoryMaster, {
  TEST_INVENTORY_OPTION_TYPES,
} from '../models/BreederTestInventoryMaster.js';
import { isBreederTestMastersEnabled } from '../config/env.js';

export const DESIGNATED_TEST_MASTER_SEEDS = {
  feed_item: [
    { code: 'TEST-FEED-01', name: 'TEST - Pre-Starter Feed', defaultUnit: 'Kg' },
    { code: 'TEST-FEED-02', name: 'TEST - Starter Feed', defaultUnit: 'Kg' },
    { code: 'TEST-FEED-03', name: 'TEST - Layer Feed', defaultUnit: 'Kg' },
  ],
  godown: [
    { code: 'TEST-GDN-01', name: 'TEST - Main Feed Godown', defaultUnit: '' },
    { code: 'TEST-GDN-02', name: 'TEST - Breeder Feed Store', defaultUnit: '' },
  ],
  medicine_item: [
    { code: 'TEST-MED-01', name: "TEST - Marek's Vaccine", defaultUnit: 'Doses' },
    { code: 'TEST-MED-02', name: 'TEST - Newcastle Disease Vaccine', defaultUnit: 'Doses' },
    { code: 'TEST-MED-03', name: 'TEST - Infectious Bronchitis Vaccine', defaultUnit: 'Doses' },
  ],
};

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
}

/**
 * Ensures the designated temporary TEST master records exist in the isolated
 * `breeder_test_inventory_masters` collection for the given company.
 * Only executes when testing mode (`BREEDER_ALLOW_TEST_MASTERS !== 'false'`) is active.
 */
export async function ensureTestInventoryMastersForCompany(
  companyId,
  optionTypes = TEST_INVENTORY_OPTION_TYPES
) {
  if (!isBreederTestMastersEnabled() || !isValidObjectId(companyId)) {
    return [];
  }

  const validTypes = optionTypes.filter((t) => TEST_INVENTORY_OPTION_TYPES.includes(t));
  if (validTypes.length === 0) return [];

  const companyObjId = new mongoose.Types.ObjectId(companyId);

  const existingDocs = await BreederTestInventoryMaster.find({
    company: companyObjId,
    optionType: { $in: validTypes },
  })
    .select('_id company branch optionType code name defaultUnit isTestMaster status')
    .sort({ code: 1 })
    .lean();

  const existingKeys = new Set(existingDocs.map((d) => `${d.optionType}::${d.code}`));
  const toInsert = [];

  for (const type of validTypes) {
    const seeds = DESIGNATED_TEST_MASTER_SEEDS[type] || [];
    for (const seed of seeds) {
      const key = `${type}::${seed.code}`;
      if (!existingKeys.has(key)) {
        toInsert.push({
          company: companyObjId,
          branch: null,
          optionType: type,
          code: seed.code,
          name: seed.name,
          defaultUnit: seed.defaultUnit || '',
          isTestMaster: true,
          status: 'active',
        });
      }
    }
  }

  if (toInsert.length > 0) {
    try {
      await BreederTestInventoryMaster.insertMany(toInsert, { ordered: false });
    } catch (err) {
      // Ignore concurrent duplicate key initialization races
      if (err?.code !== 11000 && !Array.isArray(err?.writeErrors)) {
        throw err;
      }
    }
    return BreederTestInventoryMaster.find({
      company: companyObjId,
      optionType: { $in: validTypes },
      status: 'active',
    })
      .select('_id company branch optionType code name defaultUnit isTestMaster status')
      .sort({ code: 1 })
      .lean();
  }

  return existingDocs.filter((d) => d.status === 'active');
}

/**
 * Looks up a temporary test master record by ObjectId and company, strictly honoring
 * the designated testing mode flag (unless `allowExistingReadOnly` is set for
 * already-persisted records).
 */
export async function findTestInventoryMasterById(
  companyId,
  id,
  optionType,
  { allowExistingReadOnly = false } = {}
) {
  if (!isValidObjectId(companyId) || !isValidObjectId(id)) {
    return null;
  }
  if (!allowExistingReadOnly && !isBreederTestMastersEnabled()) {
    return null;
  }

  return BreederTestInventoryMaster.findOne({
    _id: id,
    company: companyId,
    optionType,
    status: 'active',
  })
    .select('_id company branch optionType code name defaultUnit isTestMaster status')
    .lean();
}

/**
 * Populates `feedItem` (StockItem or BreederTestInventoryMaster) and
 * `godown` (Warehouse or BreederTestInventoryMaster) on lean feed detail docs
 * without losing unpopulated ObjectIds or modifying production collections.
 */
export async function hydrateFeedAndGodownRefs(docs, { StockItemModel, WarehouseModel } = {}) {
  if (!Array.isArray(docs) || docs.length === 0) return docs;

  const feedIds = Array.from(
    new Set(
      docs
        .map((d) => String(d?.feedItem?._id || d?.feedItem || ''))
        .filter((id) => isValidObjectId(id))
    )
  ).map((id) => new mongoose.Types.ObjectId(id));

  const godownIds = Array.from(
    new Set(
      docs
        .map((d) => String(d?.godown?._id || d?.godown || ''))
        .filter((id) => isValidObjectId(id))
    )
  ).map((id) => new mongoose.Types.ObjectId(id));

  const combinedIds = [...feedIds, ...godownIds];

  const [stockItems, warehouses, testMasters] = await Promise.all([
    StockItemModel && feedIds.length > 0
      ? StockItemModel.find({ _id: { $in: feedIds } }).select('_id name code status').lean()
      : [],
    WarehouseModel && godownIds.length > 0
      ? WarehouseModel.find({ _id: { $in: godownIds } }).select('_id name code status').lean()
      : [],
    combinedIds.length > 0
      ? BreederTestInventoryMaster.find({ _id: { $in: combinedIds } })
          .select('_id optionType code name defaultUnit isTestMaster status')
          .lean()
      : [],
  ]);

  const feedMap = new Map(stockItems.map((s) => [String(s._id), { ...s, isTestMaster: false }]));
  const godownMap = new Map(warehouses.map((w) => [String(w._id), { ...w, isTestMaster: false }]));

  for (const t of testMasters) {
    const tObj = {
      _id: t._id,
      name: t.name,
      code: t.code,
      status: t.status,
      defaultUnit: t.defaultUnit || '',
      isTestMaster: true,
    };
    if (t.optionType === 'feed_item' && !feedMap.has(String(t._id))) {
      feedMap.set(String(t._id), tObj);
    } else if (t.optionType === 'godown' && !godownMap.has(String(t._id))) {
      godownMap.set(String(t._id), tObj);
    }
  }

  for (const doc of docs) {
    if (!doc) continue;
    if (doc.feedItem) {
      const fId = String(doc.feedItem?._id || doc.feedItem);
      const matched = feedMap.get(fId);
      if (matched) doc.feedItem = matched;
    }
    if (doc.godown) {
      const gId = String(doc.godown?._id || doc.godown);
      const matched = godownMap.get(gId);
      if (matched) doc.godown = matched;
    }
  }

  return docs;
}

/**
 * Populates `medicineItem` (StockItem + UOM or BreederTestInventoryMaster) on lean
 * vaccination logs and reports without losing ObjectIds across collections.
 */
export async function hydrateMedicineRefs(docs, { StockItemModel } = {}) {
  if (!Array.isArray(docs) || docs.length === 0) return docs;

  const medIds = Array.from(
    new Set(
      docs
        .map((d) => String(d?.medicineItem?._id || d?.medicineItem || ''))
        .filter((id) => isValidObjectId(id))
    )
  ).map((id) => new mongoose.Types.ObjectId(id));

  if (medIds.length === 0) return docs;

  const [stockItems, testMasters] = await Promise.all([
    StockItemModel
      ? StockItemModel.find({ _id: { $in: medIds } })
          .select('_id name code status uom')
          .populate('uom', 'name symbol code')
          .lean()
      : [],
    BreederTestInventoryMaster.find({ _id: { $in: medIds }, optionType: 'medicine_item' })
      .select('_id optionType code name defaultUnit isTestMaster status')
      .lean(),
  ]);

  const medMap = new Map(stockItems.map((m) => [String(m._id), { ...m, isTestMaster: false }]));
  for (const t of testMasters) {
    if (!medMap.has(String(t._id))) {
      medMap.set(String(t._id), {
        _id: t._id,
        name: t.name,
        code: t.code,
        status: t.status,
        uom: null,
        defaultUnit: t.defaultUnit || 'Doses',
        isTestMaster: true,
      });
    }
  }

  for (const doc of docs) {
    if (!doc || !doc.medicineItem) continue;
    const mId = String(doc.medicineItem?._id || doc.medicineItem);
    const matched = medMap.get(mId);
    if (matched) doc.medicineItem = matched;
  }

  return docs;
}

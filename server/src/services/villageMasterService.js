import mongoose from 'mongoose';
import { VillageMaster, VillageMasterCounter, normalizeVillageText } from '../models/VillageMaster.js';
import Fpo from '../models/Fpo.js';
import AuditLog from '../models/AuditLog.js';

const COUNTER_ID = 'village_master_code';
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const GENERIC_PIN_REGEX = /^[A-Za-z0-9\-\s]{3,12}$/;
const MAX_QUANTITY = 999999999;
const QUANTITY_FIELDS = [
  { key: 'noOfMember', label: 'No. Of Member', whole: true },
  { key: 'totalProductionSpaceSqFt', label: 'Total Production Space (Sq. Ft.)', whole: false },
  { key: 'totalPlacementCapacityBirds', label: 'Total Placement Capacity (Birds)', whole: true },
];

export class VillageMasterError extends Error {
  constructor(message, code = 'VILLAGE_MASTER_ERROR', statusCode = 400, details = null) {
    super(message);
    this.name = 'VillageMasterError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function formatVillageCode(seq) {
  return `VIL-${String(seq).padStart(4, '0')}`;
}

function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toDto(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    _id: String(obj._id),
    villageCode: obj.villageCode,
    countryName: obj.countryName,
    stateName: obj.stateName,
    district: obj.district,
    tehsilName: obj.tehsilName,
    blockName: obj.blockName,
    villageName: obj.villageName,
    pinCode: obj.pinCode,
    fpoId: obj.fpoId ? String(obj.fpoId?._id || obj.fpoId) : null,
    fpoCode: obj.fpoCode,
    fpoName: obj.fpoName,
    spAssigned: obj.spAssigned || '',
    noOfMember: Number(obj.noOfMember || 0),
    totalProductionSpaceSqFt: Number(obj.totalProductionSpaceSqFt || 0),
    totalPlacementCapacityBirds: Number(obj.totalPlacementCapacityBirds || 0),
    status: obj.status || 'active',
    companyId: obj.companyId ? String(obj.companyId) : null,
    createdBy: obj.createdBy ? String(obj.createdBy) : null,
    updatedBy: obj.updatedBy ? String(obj.updatedBy) : null,
    createdAt: obj.createdAt || null,
    updatedAt: obj.updatedAt || null,
  };
}

async function syncCounterToExistingMax() {
  const existingMaxDoc = await VillageMaster.findOne({}, { villageCode: 1 })
    .sort({ villageCode: -1 })
    .lean();
  let maxSeq = 0;
  if (existingMaxDoc?.villageCode) {
    const match = String(existingMaxDoc.villageCode).match(/(\d+)$/);
    if (match) maxSeq = Number(match[1]) || 0;
  }
  const counter = await VillageMasterCounter.findById(COUNTER_ID).lean();
  if (!counter || (counter.seq || 0) < maxSeq) {
    await VillageMasterCounter.findByIdAndUpdate(
      COUNTER_ID,
      { $max: { seq: maxSeq } },
      { upsert: true }
    );
  }
  return Math.max(counter?.seq || 0, maxSeq);
}

export async function previewNextVillageMasterCode() {
  const currentSeq = await syncCounterToExistingMax();
  return formatVillageCode(currentSeq + 1);
}

async function allocateNextVillageMasterCode() {
  await syncCounterToExistingMax();
  const counter = await VillageMasterCounter.findByIdAndUpdate(
    COUNTER_ID,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return formatVillageCode(counter.seq);
}

function validateAndSanitizePayload(payload = {}, { isUpdate = false } = {}) {
  const errors = {};
  const countryName = String(payload.countryName ?? '').trim().replace(/\s+/g, ' ');
  const stateName = String(payload.stateName ?? '').trim().replace(/\s+/g, ' ');
  const district = String(payload.district ?? '').trim().replace(/\s+/g, ' ');
  const tehsilName = String(payload.tehsilName ?? '').trim().replace(/\s+/g, ' ');
  const blockName = String(payload.blockName ?? '').trim().replace(/\s+/g, ' ');
  const villageName = String(payload.villageName ?? '').trim().replace(/\s+/g, ' ');
  const pinCode = String(payload.pinCode ?? '').trim();
  const fpoIdRaw = payload.fpoId ? String(payload.fpoId).trim() : '';
  const fpoCodeRaw = payload.fpoCode ? String(payload.fpoCode).trim().toUpperCase() : '';

  if (!countryName) errors.countryName = 'Country Name is required.';
  if (!stateName) errors.stateName = 'State Name is required.';
  if (!district) errors.district = 'District is required.';
  if (!tehsilName) errors.tehsilName = 'Tehsil Name is required.';
  if (!blockName) errors.blockName = 'Block Name is required.';
  if (!villageName) errors.villageName = 'Village Name is required.';

  if (!pinCode) {
    errors.pinCode = 'Pin Code is required.';
  } else {
    const isIndia = normalizeVillageText(countryName || 'India') === 'india';
    if (isIndia ? !INDIAN_PIN_REGEX.test(pinCode) : !GENERIC_PIN_REGEX.test(pinCode)) {
      errors.pinCode = isIndia
        ? 'Pin Code must be a valid 6-digit Indian PIN code (e.g., 466554).'
        : 'Pin Code must be 3 to 12 alphanumeric characters.';
    }
  }

  if (!isUpdate && !fpoIdRaw && !fpoCodeRaw) {
    errors.fpoCode = 'FPO Code is required.';
  } else if (fpoIdRaw && !mongoose.Types.ObjectId.isValid(fpoIdRaw)) {
    errors.fpoCode = 'Selected FPO reference is invalid.';
  }

  const spAssigned = String(payload.spAssigned ?? '').trim().replace(/\s+/g, ' ');
  if (spAssigned.length > 150) errors.spAssigned = 'SP Assigned cannot exceed 150 characters.';

  // Optional: an empty value is saved as 0
  const quantities = {};
  for (const { key, label, whole } of QUANTITY_FIELDS) {
    const value = Number(String(payload[key] ?? '').trim());
    if (!Number.isFinite(value) || value < 0 || value > MAX_QUANTITY || (whole && !Number.isInteger(value))) {
      errors[key] = `${label} must be a ${whole ? 'whole ' : ''}number between 0 and ${MAX_QUANTITY}.`;
    } else {
      quantities[key] = Math.round(value * 100) / 100;
    }
  }

  if (Object.keys(errors).length > 0) {
    const firstMsg = Object.values(errors)[0];
    throw new VillageMasterError(firstMsg, 'VALIDATION_ERROR', 400, { fieldErrors: errors });
  }

  return {
    countryName,
    stateName,
    district,
    tehsilName,
    blockName,
    villageName,
    pinCode,
    fpoId: fpoIdRaw || null,
    fpoCode: fpoCodeRaw || null,
    spAssigned,
    ...quantities,
  };
}

async function resolveFpoReference({ fpoId, fpoCode }, { requireActive = true } = {}) {
  let fpo = null;
  if (fpoId && mongoose.Types.ObjectId.isValid(fpoId)) {
    fpo = await Fpo.findById(fpoId).lean();
  } else if (fpoCode) {
    fpo = await Fpo.findOne({ fpoCode: String(fpoCode).trim().toUpperCase() }).lean();
  }

  if (!fpo) {
    throw new VillageMasterError(
      'Selected FPO does not exist. Please select a valid FPO Code from FPO Master.',
      'FPO_NOT_FOUND',
      400,
      { fieldErrors: { fpoCode: 'Selected FPO Code was not found.' } }
    );
  }

  if (requireActive && fpo.status !== 'active') {
    throw new VillageMasterError(
      `FPO "${fpo.fpoName}" (${fpo.fpoCode}) is inactive and cannot be assigned to a new village.`,
      'FPO_INACTIVE',
      400,
      { fieldErrors: { fpoCode: 'Only active FPOs can be selected.' } }
    );
  }

  return fpo;
}

async function writeAuditLog({ action, actorUserId, ipAddress, companyId, village, summary }) {
  try {
    await AuditLog.create({
      action,
      performedBy: actorUserId || null,
      company: companyId || null,
      targetType: 'VillageMaster',
      targetId: String(village._id),
      details: {
        villageCode: village.villageCode,
        villageName: village.villageName,
        fpoCode: village.fpoCode,
        fpoName: village.fpoName,
        stateName: village.stateName,
        district: village.district,
        status: village.status,
        summary,
      },
      ipAddress: ipAddress || '',
    });
  } catch {
    // Non-blocking audit logging failure protection
  }
}

export async function getVillageMasterLookups() {
  const fpos = await Fpo.find({})
    .select('_id fpoCode fpoName status')
    .sort({ fpoCode: 1 })
    .lean();

  const distinctStates = await VillageMaster.distinct('stateName');
  const distinctDistricts = await VillageMaster.distinct('district');

  return {
    fpos: fpos.map((f) => ({
      id: String(f._id),
      _id: String(f._id),
      fpoCode: f.fpoCode,
      fpoName: f.fpoName,
      status: f.status,
    })),
    states: distinctStates.filter(Boolean).sort((a, b) => a.localeCompare(b)),
    districts: distinctDistricts.filter(Boolean).sort((a, b) => a.localeCompare(b)),
  };
}

export async function listVillageMasters({
  search = '',
  fpoId = '',
  stateName = '',
  district = '',
  status = '',
  page = 1,
  limit = 15,
} = {}) {
  const filter = {};

  if (status === 'active' || status === 'inactive') {
    filter.status = status;
  }

  if (fpoId && mongoose.Types.ObjectId.isValid(fpoId)) {
    filter.fpoId = new mongoose.Types.ObjectId(fpoId);
  }

  if (stateName) {
    filter.normalizedState = normalizeVillageText(stateName);
  }

  if (district) {
    filter.normalizedDistrict = normalizeVillageText(district);
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const rx = new RegExp(escapeRegex(trimmedSearch), 'i');
    filter.$or = [
      { villageCode: rx },
      { villageName: rx },
      { fpoCode: rx },
      { fpoName: rx },
      { stateName: rx },
      { district: rx },
      { tehsilName: rx },
      { blockName: rx },
      { pinCode: rx },
      { spAssigned: rx },
    ];
  }

  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 15));
  const skip = (safePage - 1) * safeLimit;

  const [rows, total, totalCount, activeCount, inactiveCount] = await Promise.all([
    VillageMaster.find(filter)
      .sort({ createdAt: -1, villageCode: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    VillageMaster.countDocuments(filter),
    VillageMaster.countDocuments({}),
    VillageMaster.countDocuments({ status: 'active' }),
    VillageMaster.countDocuments({ status: 'inactive' }),
  ]);

  return {
    villages: rows.map(toDto),
    summary: {
      totalCount,
      activeCount,
      inactiveCount,
    },
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function getVillageMasterById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new VillageMasterError('Invalid Village ID format.', 'INVALID_ID', 400);
  }
  const doc = await VillageMaster.findById(id).lean();
  if (!doc) {
    throw new VillageMasterError('Village record not found.', 'NOT_FOUND', 404);
  }
  return toDto(doc);
}

async function assertNoDuplicateVillage(fields, fpoId, excludeId = null) {
  const duplicateQuery = {
    fpoId: new mongoose.Types.ObjectId(fpoId),
    normalizedCountry: normalizeVillageText(fields.countryName),
    normalizedState: normalizeVillageText(fields.stateName),
    normalizedDistrict: normalizeVillageText(fields.district),
    normalizedTehsil: normalizeVillageText(fields.tehsilName),
    normalizedBlock: normalizeVillageText(fields.blockName),
    normalizedVillageName: normalizeVillageText(fields.villageName),
  };
  if (excludeId) {
    duplicateQuery._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
  }
  const existing = await VillageMaster.findOne(duplicateQuery).lean();
  if (existing) {
    throw new VillageMasterError(
      `Village "${fields.villageName}" already exists under ${existing.fpoCode} in ${fields.blockName}, ${fields.tehsilName}, ${fields.district}, ${fields.stateName} (${existing.villageCode}).`,
      'DUPLICATE_VILLAGE',
      409,
      {
        fieldErrors: {
          villageName: `Duplicate village already exists (${existing.villageCode}).`,
        },
        existingVillageCode: existing.villageCode,
      }
    );
  }
}

export async function createVillageMaster(payload, { actorUserId, ipAddress, companyId } = {}) {
  const fields = validateAndSanitizePayload(payload, { isUpdate: false });
  const fpo = await resolveFpoReference(fields, { requireActive: true });

  await assertNoDuplicateVillage(fields, fpo._id);

  const villageCode = await allocateNextVillageMasterCode();

  try {
    const doc = await VillageMaster.create({
      villageCode,
      countryName: fields.countryName,
      stateName: fields.stateName,
      district: fields.district,
      tehsilName: fields.tehsilName,
      blockName: fields.blockName,
      villageName: fields.villageName,
      pinCode: fields.pinCode,
      fpoId: fpo._id,
      fpoCode: fpo.fpoCode,
      fpoName: fpo.fpoName,
      spAssigned: fields.spAssigned,
      noOfMember: fields.noOfMember,
      totalProductionSpaceSqFt: fields.totalProductionSpaceSqFt,
      totalPlacementCapacityBirds: fields.totalPlacementCapacityBirds,
      status: 'active',
      companyId: companyId && mongoose.Types.ObjectId.isValid(companyId) ? companyId : null,
      createdBy: actorUserId || null,
      updatedBy: actorUserId || null,
    });

    await writeAuditLog({
      action: 'VILLAGE_CREATED',
      actorUserId,
      ipAddress,
      companyId: doc.companyId,
      village: doc,
      summary: `Created Village Master ${doc.villageCode} (${doc.villageName})`,
    });

    return toDto(doc);
  } catch (err) {
    if (err?.code === 11000) {
      throw new VillageMasterError(
        `A village named "${fields.villageName}" already exists under ${fpo.fpoCode} with the same geographic details.`,
        'DUPLICATE_VILLAGE',
        409
      );
    }
    throw err;
  }
}

export async function updateVillageMaster(id, payload, { actorUserId, ipAddress, companyId } = {}) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new VillageMasterError('Invalid Village ID format.', 'INVALID_ID', 400);
  }

  const existing = await VillageMaster.findById(id);
  if (!existing) {
    throw new VillageMasterError('Village record not found.', 'NOT_FOUND', 404);
  }

  const fields = validateAndSanitizePayload(
    {
      countryName: payload.countryName ?? existing.countryName,
      stateName: payload.stateName ?? existing.stateName,
      district: payload.district ?? existing.district,
      tehsilName: payload.tehsilName ?? existing.tehsilName,
      blockName: payload.blockName ?? existing.blockName,
      villageName: payload.villageName ?? existing.villageName,
      pinCode: payload.pinCode ?? existing.pinCode,
      fpoId: payload.fpoId ?? String(existing.fpoId),
      fpoCode: payload.fpoCode ?? existing.fpoCode,
      spAssigned: payload.spAssigned ?? existing.spAssigned,
      noOfMember: payload.noOfMember ?? existing.noOfMember,
      totalProductionSpaceSqFt: payload.totalProductionSpaceSqFt ?? existing.totalProductionSpaceSqFt,
      totalPlacementCapacityBirds: payload.totalPlacementCapacityBirds ?? existing.totalPlacementCapacityBirds,
    },
    { isUpdate: true }
  );

  const isChangingFpo =
    (fields.fpoId && String(fields.fpoId) !== String(existing.fpoId)) ||
    (!fields.fpoId && fields.fpoCode && fields.fpoCode !== existing.fpoCode);

  const fpo = await resolveFpoReference(fields, { requireActive: isChangingFpo });

  await assertNoDuplicateVillage(fields, fpo._id, existing._id);

  // Village Code is immutable
  existing.countryName = fields.countryName;
  existing.stateName = fields.stateName;
  existing.district = fields.district;
  existing.tehsilName = fields.tehsilName;
  existing.blockName = fields.blockName;
  existing.villageName = fields.villageName;
  existing.pinCode = fields.pinCode;
  existing.fpoId = fpo._id;
  existing.fpoCode = fpo.fpoCode;
  existing.fpoName = fpo.fpoName;
  existing.spAssigned = fields.spAssigned;
  existing.noOfMember = fields.noOfMember;
  existing.totalProductionSpaceSqFt = fields.totalProductionSpaceSqFt;
  existing.totalPlacementCapacityBirds = fields.totalPlacementCapacityBirds;
  existing.updatedBy = actorUserId || existing.updatedBy;

  try {
    await existing.save();

    await writeAuditLog({
      action: 'VILLAGE_UPDATED',
      actorUserId,
      ipAddress,
      companyId: existing.companyId || companyId || null,
      village: existing,
      summary: `Updated Village Master ${existing.villageCode} (${existing.villageName})`,
    });

    return toDto(existing);
  } catch (err) {
    if (err?.code === 11000) {
      throw new VillageMasterError(
        `A village named "${fields.villageName}" already exists under ${fpo.fpoCode} with the same geographic details.`,
        'DUPLICATE_VILLAGE',
        409
      );
    }
    throw err;
  }
}

export async function updateVillageMasterStatus(id, nextStatus, { actorUserId, ipAddress, companyId } = {}) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new VillageMasterError('Invalid Village ID format.', 'INVALID_ID', 400);
  }
  if (nextStatus !== 'active' && nextStatus !== 'inactive') {
    throw new VillageMasterError('Status must be either "active" or "inactive".', 'INVALID_STATUS', 400);
  }

  const existing = await VillageMaster.findById(id);
  if (!existing) {
    throw new VillageMasterError('Village record not found.', 'NOT_FOUND', 404);
  }

  existing.status = nextStatus;
  existing.updatedBy = actorUserId || existing.updatedBy;
  await existing.save();

  await writeAuditLog({
    action: nextStatus === 'active' ? 'VILLAGE_ACTIVATED' : 'VILLAGE_DEACTIVATED',
    actorUserId,
    ipAddress,
    companyId: existing.companyId || companyId || null,
    village: existing,
    summary: `Marked Village Master ${existing.villageCode} as ${nextStatus}`,
  });

  return toDto(existing);
}

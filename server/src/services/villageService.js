import mongoose from 'mongoose';
import Village from '../models/Village.js';
import VillageMappingHistory from '../models/VillageMappingHistory.js';
import FpoCounter from '../models/FpoCounter.js';
import Fpo from '../models/Fpo.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import FpoBranchMapping from '../models/FpoBranchMapping.js';
import AuditLog from '../models/AuditLog.js';
import { escapeRegex } from '../utils/regex.js';

const VILLAGE_CODE_REGEX = /^VIL-(\d+)$/i;
const PIN_CODE_REGEX = /^[1-9][0-9]{5}$/;
const LGD_CODE_REGEX = /^[A-Z0-9-]{2,30}$/i;

export class VillageServiceError extends Error {
  constructor(message, code = 'VILLAGE_VALIDATION_ERROR', statusCode = 400, details = null) {
    super(message);
    this.name = 'VillageServiceError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function normalizeGeo(value = '') {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function formatVillageCode(seq) {
  return `VIL-${String(seq).padStart(3, '0')}`;
}

async function getHighestNumericVillageSuffix() {
  const docs = await Village.find({
    $or: [{ village_code: /^VIL-\d+$/i }, { village_id: /^VIL-\d+$/i }],
  })
    .select('village_code village_id')
    .lean();

  let maxSeq = 0;
  for (const doc of docs) {
    for (const raw of [doc.village_code, doc.village_id]) {
      const m = VILLAGE_CODE_REGEX.exec(String(raw || '').trim());
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
  }
  return maxSeq;
}

export async function previewNextVillageCode() {
  const [counter, maxExisting] = await Promise.all([
    FpoCounter.findOne({ key: 'VILLAGE_MASTER' }).lean(),
    getHighestNumericVillageSuffix(),
  ]);
  const counterSeq = Number(counter?.currentSequence || 0);
  let candidate = Math.max(counterSeq, maxExisting) + 1;

  while (
    await Village.exists({
      $or: [
        { village_code: formatVillageCode(candidate) },
        { village_id: formatVillageCode(candidate) },
      ],
    })
  ) {
    candidate += 1;
  }
  return formatVillageCode(candidate);
}

async function allocateNextVillageCode() {
  const maxExisting = await getHighestNumericVillageSuffix();
  await FpoCounter.findOneAndUpdate(
    { key: 'VILLAGE_MASTER' },
    {
      $setOnInsert: { key: 'VILLAGE_MASTER', prefix: 'VIL' },
      $max: { currentSequence: maxExisting },
    },
    { upsert: true, new: true }
  );

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const updated = await FpoCounter.findOneAndUpdate(
      { key: 'VILLAGE_MASTER' },
      { $inc: { currentSequence: 1 } },
      { new: true }
    );
    const code = formatVillageCode(updated.currentSequence);
    const exists = await Village.exists({
      $or: [{ village_code: code }, { village_id: code }],
    });
    if (!exists) return code;
  }

  throw new VillageServiceError('Unable to allocate unique Village Code.', 'CODE_GENERATION_FAILED', 500);
}

function mapMongoDuplicateKeyError(err) {
  if (err?.code !== 11000) return err;
  const pattern = err.keyPattern || err.keyValue || {};
  if (pattern.normalized_village_name || pattern.tehsil_normalized) {
    return new VillageServiceError(
      'A village with the same name, state, district, and tehsil already exists under this FPO.',
      'DUPLICATE_VILLAGE',
      409
    );
  }
  if (pattern.village_code || pattern.village_id) {
    return new VillageServiceError('Duplicate Village ID / Code detected.', 'DUPLICATE_VILLAGE_CODE', 409);
  }
  return new VillageServiceError('Duplicate Village record conflict.', 'DUPLICATE_VILLAGE', 409);
}

function formatVillageDto(doc) {
  return {
    id: doc._id,
    _id: doc._id,
    village_id: doc.village_id,
    village_code: doc.village_code,
    lgd_village_code: doc.lgd_village_code || '',
    village_name: doc.village_name,
    state: doc.state,
    district: doc.district,
    tehsil: doc.tehsil,
    pincode: doc.pincode,
    fpo_id: doc.fpo_id?._id || doc.fpo_id,
    fpo:
      doc.fpo_id && typeof doc.fpo_id === 'object' && doc.fpo_id.fpoCode
        ? {
            _id: doc.fpo_id._id,
            fpoCode: doc.fpo_id.fpoCode,
            fpoName: doc.fpo_id.fpoName,
            status: doc.fpo_id.status,
          }
        : null,
    branch_id: doc.branch_id?._id || doc.branch_id,
    branch:
      doc.branch_id && typeof doc.branch_id === 'object' && doc.branch_id.code
        ? {
            _id: doc.branch_id._id,
            code: doc.branch_id.code,
            name: doc.branch_id.name,
            city: doc.branch_id.city || doc.branch_id.district || '',
            state: doc.branch_id.state || '',
            status: doc.branch_id.status,
          }
        : null,
    company_id: doc.company_id?._id || doc.company_id,
    company:
      doc.company_id && typeof doc.company_id === 'object' && doc.company_id.name
        ? {
            _id: doc.company_id._id,
            name: doc.company_id.name,
            code: doc.company_id.code || '',
            status: doc.company_id.status,
          }
        : null,
    status: doc.status,
    created_by: doc.created_by || null,
    updated_by: doc.updated_by || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function buildTenantQuery({ isSuperAdmin, assignedCompanyIds = [] }) {
  if (isSuperAdmin) return {};
  return { company_id: { $in: assignedCompanyIds } };
}

function assertTenantAccess(companyId, { isSuperAdmin, assignedCompanyIds = [] }) {
  if (isSuperAdmin) return;
  if (!assignedCompanyIds.includes(String(companyId))) {
    throw new VillageServiceError('Cross-company access denied for this village.', 'FORBIDDEN', 403);
  }
}

async function resolveAndValidateFpoBranchMapping({ fpoId, branchId, isSuperAdmin, assignedCompanyIds }) {
  if (!mongoose.Types.ObjectId.isValid(fpoId)) {
    throw new VillageServiceError('Valid fpo_id is required.', 'VALIDATION_ERROR', 400, { fpo_id: 'Select a valid FPO.' });
  }
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    throw new VillageServiceError('Valid branch_id is required.', 'VALIDATION_ERROR', 400, { branch_id: 'Select a valid Branch.' });
  }

  const [fpo, branch, activeMapping] = await Promise.all([
    Fpo.findById(fpoId).lean(),
    Branch.findById(branchId).lean(),
    FpoBranchMapping.findOne({ fpo_id: fpoId, branch_id: branchId, status: 'active' }).lean(),
  ]);

  if (!fpo) {
    throw new VillageServiceError('Selected FPO does not exist.', 'FPO_NOT_FOUND', 404, { fpo_id: 'Selected FPO does not exist.' });
  }
  if (fpo.status !== 'active') {
    throw new VillageServiceError('Cannot map a village to an inactive FPO.', 'FPO_INACTIVE', 400, { fpo_id: 'Selected FPO is inactive.' });
  }
  if (!branch) {
    throw new VillageServiceError('Selected Branch does not exist.', 'BRANCH_NOT_FOUND', 404, { branch_id: 'Selected Branch does not exist.' });
  }
  if (branch.status !== 'active') {
    throw new VillageServiceError('Cannot map a village to an inactive Branch.', 'BRANCH_INACTIVE', 400, { branch_id: 'Selected Branch is inactive.' });
  }

  if (fpo.company && String(fpo.company) !== String(branch.company)) {
    throw new VillageServiceError(
      'Cross-company mapping denied: Branch company does not match FPO company.',
      'CROSS_COMPANY_MAPPING',
      400
    );
  }

  if (!activeMapping) {
    throw new VillageServiceError(
      'Selected Branch is not actively mapped to the selected FPO in FPO Branch Mapping.',
      'UNMAPPED_FPO_BRANCH',
      400,
      { branch_id: 'Branch must have an active FPO Branch Mapping with the selected FPO.' }
    );
  }

  const company = await Company.findById(activeMapping.company_id).lean();
  if (!company || company.status !== 'active') {
    throw new VillageServiceError('Associated Company is inactive or missing.', 'COMPANY_INACTIVE', 400);
  }

  assertTenantAccess(company._id, { isSuperAdmin, assignedCompanyIds });

  return { fpo, branch, company, activeMapping };
}

function validateGeoFields(rawInput, existingDoc = null) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const errors = {};

  const village_name = String(input.village_name ?? existingDoc?.village_name ?? '').trim().replace(/\s+/g, ' ');
  if (!village_name || village_name.length < 2 || village_name.length > 120) {
    errors.village_name = 'Village Name is required (2 to 120 characters).';
  }

  const state = String(input.state ?? existingDoc?.state ?? '').trim().replace(/\s+/g, ' ');
  if (!state || state.length < 2) {
    errors.state = 'State is required.';
  }

  const district = String(input.district ?? existingDoc?.district ?? '').trim().replace(/\s+/g, ' ');
  if (!district || district.length < 2) {
    errors.district = 'District is required.';
  }

  const tehsil = String(input.tehsil ?? existingDoc?.tehsil ?? '').trim().replace(/\s+/g, ' ');
  if (!tehsil || tehsil.length < 2) {
    errors.tehsil = 'Tehsil is required.';
  }

  const pincode = String(input.pincode ?? existingDoc?.pincode ?? '').trim();
  if (!pincode) {
    errors.pincode = 'PIN Code is required.';
  } else if (!PIN_CODE_REGEX.test(pincode)) {
    errors.pincode = 'PIN Code must be a valid 6-digit Indian PIN code.';
  }

  const lgd_village_code = String(
    input.lgd_village_code !== undefined ? input.lgd_village_code : (existingDoc?.lgd_village_code || '')
  )
    .trim()
    .toUpperCase();
  if (lgd_village_code && !LGD_CODE_REGEX.test(lgd_village_code)) {
    errors.lgd_village_code = 'LGD Village Code must be 2 to 30 alphanumeric/hyphen characters.';
  }

  if (Object.keys(errors).length > 0) {
    throw new VillageServiceError(Object.values(errors)[0], 'VALIDATION_ERROR', 400, errors);
  }

  return { village_name, state, district, tehsil, pincode, lgd_village_code };
}

export async function getVillageLookups({ isSuperAdmin = false, assignedCompanyIds = [] } = {}) {
  const fpoFilter = { status: 'active' };
  const mappingFilter = { status: 'active' };
  if (!isSuperAdmin) {
    fpoFilter.$or = [{ company: null }, { company: { $in: assignedCompanyIds } }];
    mappingFilter.company_id = { $in: assignedCompanyIds };
  }

  const [fpos, activeMappings, states] = await Promise.all([
    Fpo.find(fpoFilter).select('fpoCode fpoName company status').sort({ fpoCode: 1 }).lean(),
    FpoBranchMapping.find(mappingFilter)
      .populate('branch_id', 'code name city district state status company')
      .populate('company_id', 'name code status')
      .lean(),
    Village.distinct('state', buildTenantQuery({ isSuperAdmin, assignedCompanyIds })),
  ]);

  const mappedBranchesByFpo = {};
  for (const m of activeMappings) {
    if (!m.branch_id || m.branch_id.status !== 'active') continue;
    const key = String(m.fpo_id);
    if (!mappedBranchesByFpo[key]) mappedBranchesByFpo[key] = [];
    mappedBranchesByFpo[key].push({
      mapping_id: m.mapping_id,
      _id: m.branch_id._id,
      code: m.branch_id.code,
      name: m.branch_id.name,
      city: m.branch_id.city || m.branch_id.district || '',
      state: m.branch_id.state || '',
      company_id: m.company_id?._id || m.company_id,
      companyName: m.company_id?.name || '',
      is_primary: Boolean(m.is_primary),
    });
  }

  return {
    fpos: fpos.map((f) => ({
      _id: f._id,
      fpoCode: f.fpoCode,
      fpoName: f.fpoName,
      company: f.company || null,
    })),
    mappedBranchesByFpo,
    states: states.filter(Boolean).sort(),
  };
}

export async function listVillages({
  search = '',
  fpoId = '',
  branchId = '',
  state = '',
  district = '',
  tehsil = '',
  status = '',
  page = 1,
  limit = 20,
  isSuperAdmin = false,
  assignedCompanyIds = [],
} = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const andFilters = [];
  const tenantQuery = buildTenantQuery({ isSuperAdmin, assignedCompanyIds });
  if (Object.keys(tenantQuery).length > 0) andFilters.push(tenantQuery);

  if (fpoId) {
    if (!mongoose.Types.ObjectId.isValid(fpoId)) {
      throw new VillageServiceError('Invalid fpoId filter.', 'INVALID_ID', 400);
    }
    andFilters.push({ fpo_id: new mongoose.Types.ObjectId(fpoId) });
  }
  if (branchId) {
    if (!mongoose.Types.ObjectId.isValid(branchId)) {
      throw new VillageServiceError('Invalid branchId filter.', 'INVALID_ID', 400);
    }
    andFilters.push({ branch_id: new mongoose.Types.ObjectId(branchId) });
  }
  if (state) andFilters.push({ state_normalized: normalizeGeo(state) });
  if (district) andFilters.push({ district_normalized: normalizeGeo(district) });
  if (tehsil) andFilters.push({ tehsil_normalized: normalizeGeo(tehsil) });

  const normStatus = String(status || '').trim().toLowerCase();
  if (['active', 'inactive'].includes(normStatus)) {
    andFilters.push({ status: normStatus });
  }

  const cleanedSearch = String(search || '').trim();
  if (cleanedSearch) {
    const rx = new RegExp(escapeRegex(cleanedSearch), 'i');
    andFilters.push({
      $or: [
        { village_id: rx },
        { village_code: rx },
        { lgd_village_code: rx },
        { village_name: rx },
        { tehsil: rx },
        { district: rx },
        { pincode: rx },
      ],
    });
  }

  const query = andFilters.length > 0 ? { $and: andFilters } : {};
  const baseTenant = Object.keys(tenantQuery).length > 0 ? tenantQuery : {};

  const [rows, total, totalCount, activeCount, inactiveCount] = await Promise.all([
    Village.find(query)
      .populate('fpo_id', 'fpoCode fpoName status')
      .populate('branch_id', 'code name city district state status')
      .populate('company_id', 'name code status')
      .sort({ village_code: 1, createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    Village.countDocuments(query),
    Village.countDocuments(baseTenant),
    Village.countDocuments({ ...baseTenant, status: 'active' }),
    Village.countDocuments({ ...baseTenant, status: 'inactive' }),
  ]);

  return {
    villages: rows.map(formatVillageDto),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
    summary: {
      totalCount,
      activeCount,
      inactiveCount,
    },
  };
}

export async function getVillageById(id, { isSuperAdmin = false, assignedCompanyIds = [] } = {}) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new VillageServiceError('Invalid village identifier.', 'INVALID_ID', 400);
  }
  const doc = await Village.findById(id)
    .populate('fpo_id', 'fpoCode fpoName status')
    .populate('branch_id', 'code name city district state status')
    .populate('company_id', 'name code status')
    .lean();

  if (!doc) {
    throw new VillageServiceError('Village record not found.', 'NOT_FOUND', 404);
  }
  assertTenantAccess(doc.company_id?._id || doc.company_id, { isSuperAdmin, assignedCompanyIds });
  return formatVillageDto(doc);
}

export async function getVillageHistory(id, { isSuperAdmin = false, assignedCompanyIds = [] } = {}) {
  const village = await getVillageById(id, { isSuperAdmin, assignedCompanyIds });

  const [historyRows, auditLogs] = await Promise.all([
    VillageMappingHistory.find({ village_ref: village._id })
      .populate('fpo_id', 'fpoCode fpoName')
      .populate('branch_id', 'code name')
      .populate('company_id', 'name code')
      .populate('performed_by', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    AuditLog.find({
      action: {
        $in: [
          'VILLAGE_CREATED',
          'VILLAGE_UPDATED',
          'VILLAGE_MAPPING_CHANGED',
          'VILLAGE_ACTIVATED',
          'VILLAGE_DEACTIVATED',
          'VILLAGE_BULK_IMPORTED',
        ],
      },
      'details.village_id': village.village_id,
    })
      .populate('performedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  ]);

  return {
    village,
    history: historyRows.map((h) => ({
      _id: h._id,
      village_id: h.village_id,
      action: h.action,
      fpo: h.fpo_id ? { fpoCode: h.fpo_id.fpoCode, fpoName: h.fpo_id.fpoName } : null,
      branch: h.branch_id ? { code: h.branch_id.code, name: h.branch_id.name } : null,
      company: h.company_id ? { name: h.company_id.name } : null,
      effective_from: h.effective_from,
      effective_to: h.effective_to || null,
      remarks: h.remarks || '',
      actor: h.performed_by ? { name: h.performed_by.name, email: h.performed_by.email } : null,
      createdAt: h.createdAt,
    })),
    auditLogs: auditLogs.map((l) => ({
      _id: l._id,
      action: l.action,
      actor: l.performedBy ? { name: l.performedBy.name, email: l.performedBy.email } : null,
      details: l.details,
      createdAt: l.createdAt,
    })),
  };
}

export async function createVillage(
  rawInput,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const geo = validateGeoFields(input);
  const fpoId = String(input.fpo_id || input.fpoId || '').trim();
  const branchId = String(input.branch_id || input.branchId || '').trim();
  const { fpo, branch, company } = await resolveAndValidateFpoBranchMapping({
    fpoId,
    branchId,
    isSuperAdmin,
    assignedCompanyIds,
  });

  // Duplicate check within FPO + State + District + Tehsil + Normalized Village Name
  const dup = await Village.findOne({
    fpo_id: fpo._id,
    state_normalized: normalizeGeo(geo.state),
    district_normalized: normalizeGeo(geo.district),
    tehsil_normalized: normalizeGeo(geo.tehsil),
    normalized_village_name: normalizeGeo(geo.village_name),
  }).lean();
  if (dup) {
    throw new VillageServiceError(
      `Village "${geo.village_name}" (${geo.tehsil}, ${geo.district}, ${geo.state}) already exists under FPO "${fpo.fpoName}".`,
      'DUPLICATE_VILLAGE',
      409
    );
  }

  const code = await allocateNextVillageCode();
  let created;
  try {
    created = await Village.create({
      village_id: code,
      village_code: code,
      ...geo,
      fpo_id: fpo._id,
      branch_id: branch._id,
      company_id: company._id,
      status: 'active',
      created_by: actorUserId || null,
      updated_by: actorUserId || null,
    });
  } catch (err) {
    throw mapMongoDuplicateKeyError(err);
  }

  await VillageMappingHistory.create({
    village_ref: created._id,
    village_id: created.village_id,
    fpo_id: fpo._id,
    branch_id: branch._id,
    company_id: company._id,
    action: 'ASSIGNED',
    effective_from: new Date(),
    effective_to: null,
    remarks: String(input.remarks || 'Initial village mapping').trim().slice(0, 300),
    performed_by: actorUserId || null,
  });

  await AuditLog.create({
    action: 'VILLAGE_CREATED',
    performedBy: actorUserId || null,
    company: company._id,
    details: {
      village_id: created.village_id,
      village_name: created.village_name,
      fpoCode: fpo.fpoCode,
      branchCode: branch.code,
      state: created.state,
      district: created.district,
      tehsil: created.tehsil,
      pincode: created.pincode,
    },
    ipAddress,
  });

  return getVillageById(created._id, { isSuperAdmin: true });
}

export async function updateVillage(
  id,
  rawInput,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new VillageServiceError('Invalid village identifier.', 'INVALID_ID', 400);
  }
  const existing = await Village.findById(id);
  if (!existing) {
    throw new VillageServiceError('Village record not found.', 'NOT_FOUND', 404);
  }
  assertTenantAccess(existing.company_id, { isSuperAdmin, assignedCompanyIds });

  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};

  // Guard immutable internal identifiers
  for (const key of ['village_id', 'village_code']) {
    if (
      input[key] !== undefined &&
      String(input[key]).trim() !== '' &&
      String(input[key]).trim().toUpperCase() !== existing[key]
    ) {
      throw new VillageServiceError(`"${key}" is permanent and cannot be modified.`, 'IMMUTABLE_FIELD', 400, {
        [key]: `${key} cannot be changed once created.`,
      });
    }
  }

  const geo = validateGeoFields(input, existing.toObject());
  const nextFpoId = String(input.fpo_id ?? input.fpoId ?? existing.fpo_id).trim();
  const nextBranchId = String(input.branch_id ?? input.branchId ?? existing.branch_id).trim();

  const mappingChanged =
    nextFpoId !== String(existing.fpo_id) || nextBranchId !== String(existing.branch_id);

  let nextCompanyId = existing.company_id;
  let fpoObj = null;
  let branchObj = null;

  if (mappingChanged) {
    const resolved = await resolveAndValidateFpoBranchMapping({
      fpoId: nextFpoId,
      branchId: nextBranchId,
      isSuperAdmin,
      assignedCompanyIds,
    });
    nextCompanyId = resolved.company._id;
    fpoObj = resolved.fpo;
    branchObj = resolved.branch;
  }

  const dup = await Village.findOne({
    _id: { $ne: existing._id },
    fpo_id: nextFpoId,
    state_normalized: normalizeGeo(geo.state),
    district_normalized: normalizeGeo(geo.district),
    tehsil_normalized: normalizeGeo(geo.tehsil),
    normalized_village_name: normalizeGeo(geo.village_name),
  }).lean();
  if (dup) {
    throw new VillageServiceError(
      `Another village with the same name, state, district, and tehsil already exists under the selected FPO.`,
      'DUPLICATE_VILLAGE',
      409
    );
  }

  const prevFpoId = existing.fpo_id;
  const prevBranchId = existing.branch_id;

  existing.village_name = geo.village_name;
  existing.state = geo.state;
  existing.district = geo.district;
  existing.tehsil = geo.tehsil;
  existing.pincode = geo.pincode;
  existing.lgd_village_code = geo.lgd_village_code;
  existing.fpo_id = nextFpoId;
  existing.branch_id = nextBranchId;
  existing.company_id = nextCompanyId;
  existing.updated_by = actorUserId || null;

  try {
    await existing.save();
  } catch (err) {
    throw mapMongoDuplicateKeyError(err);
  }

  if (mappingChanged) {
    const now = new Date();
    await VillageMappingHistory.updateMany(
      { village_ref: existing._id, effective_to: null },
      { $set: { effective_to: now } }
    );
    await VillageMappingHistory.create({
      village_ref: existing._id,
      village_id: existing.village_id,
      fpo_id: existing.fpo_id,
      branch_id: existing.branch_id,
      company_id: existing.company_id,
      action: 'REASSIGNED',
      effective_from: now,
      effective_to: null,
      remarks: String(input.remarks || 'FPO/Branch mapping updated').trim().slice(0, 300),
      performed_by: actorUserId || null,
    });

    await AuditLog.create({
      action: 'VILLAGE_MAPPING_CHANGED',
      performedBy: actorUserId || null,
      company: existing.company_id,
      details: {
        village_id: existing.village_id,
        previous_fpo_id: prevFpoId,
        previous_branch_id: prevBranchId,
        new_fpo_id: existing.fpo_id,
        new_branch_id: existing.branch_id,
        fpoCode: fpoObj?.fpoCode || '',
        branchCode: branchObj?.code || '',
      },
      ipAddress,
    });
  } else {
    await AuditLog.create({
      action: 'VILLAGE_UPDATED',
      performedBy: actorUserId || null,
      company: existing.company_id,
      details: {
        village_id: existing.village_id,
        village_name: existing.village_name,
        pincode: existing.pincode,
      },
      ipAddress,
    });
  }

  return getVillageById(existing._id, { isSuperAdmin: true });
}

export async function updateVillageStatus(
  id,
  nextStatusRaw,
  { actorUserId, ipAddress = null, remarks = '', isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new VillageServiceError('Invalid village identifier.', 'INVALID_ID', 400);
  }
  const nextStatus = String(nextStatusRaw || '').trim().toLowerCase();
  if (!['active', 'inactive'].includes(nextStatus)) {
    throw new VillageServiceError('Status must be either "active" or "inactive".', 'INVALID_STATUS', 400);
  }

  const existing = await Village.findById(id);
  if (!existing) {
    throw new VillageServiceError('Village record not found.', 'NOT_FOUND', 404);
  }
  assertTenantAccess(existing.company_id, { isSuperAdmin, assignedCompanyIds });

  const previousStatus = existing.status;
  existing.status = nextStatus;
  existing.updated_by = actorUserId || null;
  await existing.save();

  await VillageMappingHistory.create({
    village_ref: existing._id,
    village_id: existing.village_id,
    fpo_id: existing.fpo_id,
    branch_id: existing.branch_id,
    company_id: existing.company_id,
    action: nextStatus === 'active' ? 'ACTIVATED' : 'DEACTIVATED',
    effective_from: new Date(),
    effective_to: null,
    remarks: String(remarks || `Status changed from ${previousStatus} to ${nextStatus}`).trim().slice(0, 300),
    performed_by: actorUserId || null,
  });

  await AuditLog.create({
    action: nextStatus === 'active' ? 'VILLAGE_ACTIVATED' : 'VILLAGE_DEACTIVATED',
    performedBy: actorUserId || null,
    company: existing.company_id,
    details: {
      village_id: existing.village_id,
      village_name: existing.village_name,
      previousStatus,
      nextStatus,
    },
    ipAddress,
  });

  return getVillageById(existing._id, { isSuperAdmin: true });
}

/**
 * Excel/CSV Data Migration Readiness — Validate & Preview without inserting records.
 */
export async function validateVillageImportRows(rows = [], { isSuperAdmin = false, assignedCompanyIds = [] } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new VillageServiceError('No rows provided for import validation.', 'EMPTY_IMPORT', 400);
  }
  if (rows.length > 2000) {
    throw new VillageServiceError('Maximum 2,000 village rows can be validated per batch.', 'IMPORT_LIMIT_EXCEEDED', 400);
  }

  // Codes are matched only within the user's own companies: another company may use the same branch code
  const own = { $in: assignedCompanyIds };
  const [fpos, branches, activeMappings, existingVillages] = await Promise.all([
    Fpo.find({ status: 'active', ...(isSuperAdmin ? {} : { $or: [{ company: null }, { company: own }] }) })
      .select('_id fpoCode fpoName company')
      .lean(),
    Branch.find({ status: 'active', ...(isSuperAdmin ? {} : { company: own }) }).select('_id code name company').lean(),
    FpoBranchMapping.find({ status: 'active', ...(isSuperAdmin ? {} : { company_id: own }) })
      .select('fpo_id branch_id company_id')
      .lean(),
    Village.find({}).select('fpo_id state_normalized district_normalized tehsil_normalized normalized_village_name').lean(),
  ]);

  const fpoByCode = new Map(fpos.map((f) => [f.fpoCode.toUpperCase(), f]));
  const fpoById = new Map(fpos.map((f) => [String(f._id), f]));
  const branchByCode = new Map();
  for (const b of branches) {
    branchByCode.set(`${String(b.company)}:${b.code.toUpperCase()}`, b);
    branchByCode.set(b.code.toUpperCase(), b);
  }
  const branchById = new Map(branches.map((b) => [String(b._id), b]));

  const activeMappingSet = new Set(
    activeMappings.map((m) => `${String(m.fpo_id)}:${String(m.branch_id)}`)
  );
  const mappingCompanyMap = new Map(
    activeMappings.map((m) => [`${String(m.fpo_id)}:${String(m.branch_id)}`, String(m.company_id)])
  );

  const existingKeys = new Set(
    existingVillages.map(
      (v) =>
        `${String(v.fpo_id)}|${v.state_normalized}|${v.district_normalized}|${v.tehsil_normalized}|${v.normalized_village_name}`
    )
  );
  const seenInFile = new Set();

  const validRows = [];
  const errors = [];
  let duplicateCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i] || {};
    const rowNumber = Number(raw.rowNumber || i + 2);
    const rowErrors = [];

    const village_name = String(raw.village_name || '').trim().replace(/\s+/g, ' ');
    const state = String(raw.state || '').trim().replace(/\s+/g, ' ');
    const district = String(raw.district || '').trim().replace(/\s+/g, ' ');
    const tehsil = String(raw.tehsil || '').trim().replace(/\s+/g, ' ');
    const pincode = String(raw.pincode || '').trim();
    const lgd_village_code = String(raw.lgd_village_code || '').trim().toUpperCase();
    const fpoRef = String(raw.fpo_code || raw.fpo_id || '').trim();
    const branchRef = String(raw.branch_code || raw.branch_id || '').trim();

    if (!village_name || village_name.length < 2) rowErrors.push('Village Name is required (min 2 chars).');
    if (!state) rowErrors.push('State is required.');
    if (!district) rowErrors.push('District is required.');
    if (!tehsil) rowErrors.push('Tehsil is required.');
    if (!PIN_CODE_REGEX.test(pincode)) rowErrors.push('Invalid 6-digit Indian PIN Code.');
    if (lgd_village_code && !LGD_CODE_REGEX.test(lgd_village_code)) rowErrors.push('Invalid LGD Village Code.');

    const fpo = fpoById.get(fpoRef) || fpoByCode.get(fpoRef.toUpperCase()) || null;
    if (!fpo) rowErrors.push(`Active FPO not found for "${fpoRef || '(blank)'}".`);

    let branch = branchById.get(branchRef) || null;
    if (!branch && fpo?.company) {
      branch = branchByCode.get(`${String(fpo.company)}:${branchRef.toUpperCase()}`) || null;
    }
    if (!branch) {
      branch = branchByCode.get(branchRef.toUpperCase()) || null;
    }
    if (!branch) rowErrors.push(`Active Branch not found for "${branchRef || '(blank)'}".`);

    let companyId = '';
    if (fpo && branch) {
      const pairKey = `${String(fpo._id)}:${String(branch._id)}`;
      if (!activeMappingSet.has(pairKey)) {
        rowErrors.push(`Branch "${branch.code}" is not actively mapped to FPO "${fpo.fpoCode}".`);
      } else {
        companyId = mappingCompanyMap.get(pairKey);
        if (!isSuperAdmin && !assignedCompanyIds.includes(companyId)) {
          rowErrors.push('Cross-company access denied for this FPO/Branch mapping.');
        }
      }
    }

    let isDuplicate = false;
    if (fpo && state && district && tehsil && village_name) {
      const dupKey = `${String(fpo._id)}|${normalizeGeo(state)}|${normalizeGeo(district)}|${normalizeGeo(tehsil)}|${normalizeGeo(village_name)}`;
      if (existingKeys.has(dupKey)) {
        rowErrors.push('Duplicate: Village already exists in database under this FPO/location.');
        isDuplicate = true;
      } else if (seenInFile.has(dupKey)) {
        rowErrors.push('Duplicate: Repeated village row inside the uploaded file.');
        isDuplicate = true;
      } else {
        seenInFile.add(dupKey);
      }
    }

    if (rowErrors.length > 0) {
      if (isDuplicate) duplicateCount += 1;
      errors.push({
        rowNumber,
        village_name,
        fpo_code: fpoRef,
        branch_code: branchRef,
        isDuplicate,
        messages: rowErrors,
      });
    } else {
      validRows.push({
        rowNumber,
        village_name,
        state,
        district,
        tehsil,
        pincode,
        lgd_village_code,
        fpo_id: fpo._id,
        fpoCode: fpo.fpoCode,
        branch_id: branch._id,
        branchCode: branch.code,
        company_id: companyId,
      });
    }
  }

  return {
    summary: {
      totalRows: rows.length,
      validCount: validRows.length,
      invalidCount: errors.length,
      duplicateCount,
    },
    validRows,
    errors,
  };
}

export async function bulkImportVillages(rows = [], { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}) {
  const preview = await validateVillageImportRows(rows, { isSuperAdmin, assignedCompanyIds });
  if (preview.validRows.length === 0) {
    throw new VillageServiceError(
      'No valid rows available to import. Fix validation errors and retry.',
      'NO_VALID_IMPORT_ROWS',
      400,
      preview
    );
  }

  const imported = [];
  const failed = [];

  for (const row of preview.validRows) {
    try {
      const code = await allocateNextVillageCode();
      const doc = await Village.create({
        village_id: code,
        village_code: code,
        lgd_village_code: row.lgd_village_code,
        village_name: row.village_name,
        state: row.state,
        district: row.district,
        tehsil: row.tehsil,
        pincode: row.pincode,
        fpo_id: row.fpo_id,
        branch_id: row.branch_id,
        company_id: row.company_id,
        status: 'active',
        created_by: actorUserId || null,
        updated_by: actorUserId || null,
      });

      await VillageMappingHistory.create({
        village_ref: doc._id,
        village_id: doc.village_id,
        fpo_id: row.fpo_id,
        branch_id: row.branch_id,
        company_id: row.company_id,
        action: 'ASSIGNED',
        effective_from: new Date(),
        effective_to: null,
        remarks: 'Imported via Excel/CSV migration tool',
        performed_by: actorUserId || null,
      });

      imported.push({
        rowNumber: row.rowNumber,
        village_id: doc.village_id,
        village_code: doc.village_code,
        village_name: doc.village_name,
      });
    } catch (err) {
      failed.push({
        rowNumber: row.rowNumber,
        village_name: row.village_name,
        messages: [mapMongoDuplicateKeyError(err).message],
      });
    }
  }

  const companyIds = [...new Set(preview.validRows.map((row) => String(row.company_id)))];
  await AuditLog.create({
    action: 'VILLAGE_BULK_IMPORTED',
    performedBy: actorUserId || null,
    company: companyIds.length === 1 ? companyIds[0] : null,
    details: {
      totalSubmitted: rows.length,
      importedCount: imported.length,
      skippedInvalidCount: preview.errors.length,
      failedInsertCount: failed.length,
      duplicateCount: preview.summary.duplicateCount,
    },
    ipAddress,
  });

  return {
    summary: {
      totalSubmitted: rows.length,
      importedCount: imported.length,
      skippedInvalidCount: preview.errors.length,
      failedInsertCount: failed.length,
      duplicateCount: preview.summary.duplicateCount,
    },
    imported,
    errors: [...preview.errors, ...failed],
  };
}

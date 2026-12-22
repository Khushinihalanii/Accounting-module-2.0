import mongoose from 'mongoose';
import FpoBranchMapping from '../models/FpoBranchMapping.js';
import FpoCounter from '../models/FpoCounter.js';
import Fpo from '../models/Fpo.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import Village from '../models/Village.js';
import AuditLog from '../models/AuditLog.js';
import { escapeRegex } from '../utils/regex.js';

const MAPPING_ID_REGEX = /^FBM-(\d+)$/i;

// Per-FPO in-process lock to serialize concurrent Primary Branch mutations cleanly
const fpoMutexQueues = new Map();

async function withFpoLock(fpoId, task) {
  const key = String(fpoId || 'global');
  const previous = fpoMutexQueues.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current, () => current);
  fpoMutexQueues.set(key, chained);

  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    release();
    if (fpoMutexQueues.get(key) === chained) {
      fpoMutexQueues.delete(key);
    }
  }
}

export class FpoBranchMappingError extends Error {
  constructor(message, code = 'MAPPING_VALIDATION_ERROR', statusCode = 400, details = null) {
    super(message);
    this.name = 'FpoBranchMappingError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function isUnsupportedTransactionError(err) {
  const msg = String(err?.message || '');
  return (
    msg.includes('Transaction numbers are only allowed on a replica set') ||
    msg.includes('does not support transactions') ||
    msg.includes('replica set member') ||
    err?.code === 20
  );
}

/**
 * Executes a callback inside a MongoDB transaction when replica-set transactions are supported.
 * Falls back cleanly to guarded standalone execution with explicit compensating rollback handler.
 */
async function runWithTransactionOrRollback(fn, rollbackFn = null) {
  let session = null;
  let usedTransaction = false;

  try {
    session = await mongoose.startSession();
    session.startTransaction();
    usedTransaction = true;
    const result = await fn(session);
    await session.commitTransaction();
    return result;
  } catch (err) {
    if (usedTransaction && session) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch(() => {});
      }
      if (isUnsupportedTransactionError(err)) {
        await session.endSession().catch(() => {});
        session = null;
        try {
          return await fn(null);
        } catch (standaloneErr) {
          if (rollbackFn) {
            await rollbackFn().catch(() => {});
          }
          throw standaloneErr;
        }
      }
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

function formatMappingCode(seq) {
  return `FBM-${String(seq).padStart(3, '0')}`;
}

async function getHighestNumericMappingSuffix() {
  const docs = await FpoBranchMapping.find({ mapping_id: /^FBM-\d+$/i })
    .select('mapping_id')
    .lean();

  let maxSeq = 0;
  for (const doc of docs) {
    const match = MAPPING_ID_REGEX.exec(String(doc.mapping_id || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return maxSeq;
}

async function allocateNextMappingId() {
  const maxExisting = await getHighestNumericMappingSuffix();
  await FpoCounter.findOneAndUpdate(
    { key: 'FPO_BRANCH_MAPPING' },
    {
      $setOnInsert: { key: 'FPO_BRANCH_MAPPING', prefix: 'FBM' },
      $max: { currentSequence: maxExisting },
    },
    { upsert: true, new: true }
  );

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const updated = await FpoCounter.findOneAndUpdate(
      { key: 'FPO_BRANCH_MAPPING' },
      { $inc: { currentSequence: 1 } },
      { new: true }
    );
    const candidate = formatMappingCode(updated.currentSequence);
    const exists = await FpoBranchMapping.exists({ mapping_id: candidate });
    if (!exists) return candidate;
  }

  throw new FpoBranchMappingError('Unable to allocate unique Mapping ID.', 'CODE_GENERATION_FAILED', 500);
}

function mapMongoDuplicateKeyError(err) {
  if (err?.code !== 11000) return err;
  const pattern = err.keyPattern || err.keyValue || {};
  if (pattern.fpo_id && pattern.branch_id) {
    return new FpoBranchMappingError(
      'An active mapping already exists between this FPO and Branch.',
      'DUPLICATE_ACTIVE_MAPPING',
      409
    );
  }
  if (pattern.fpo_id && !pattern.branch_id) {
    return new FpoBranchMappingError(
      'This FPO already has an active Primary Branch. Replace Primary Branch atomically.',
      'PRIMARY_BRANCH_CONFLICT',
      409
    );
  }
  if (pattern.mapping_id) {
    return new FpoBranchMappingError('Duplicate Mapping ID detected.', 'DUPLICATE_MAPPING_ID', 409);
  }
  return new FpoBranchMappingError('Duplicate FPO Branch Mapping conflict.', 'DUPLICATE_MAPPING', 409);
}

function parseValidDate(raw, fieldLabel) {
  if (!raw) {
    throw new FpoBranchMappingError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) {
    throw new FpoBranchMappingError(`Enter a valid ${fieldLabel}.`, 'VALIDATION_ERROR', 400);
  }
  return dt;
}

function formatMappingDto(doc) {
  return {
    id: doc._id,
    _id: doc._id,
    mapping_id: doc.mapping_id,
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
    is_primary: Boolean(doc.is_primary),
    status: doc.status,
    effective_from: doc.effective_from,
    effective_to: doc.effective_to || null,
    notes: doc.notes || '',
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

function assertTenantCompanyAccess(companyId, { isSuperAdmin, assignedCompanyIds = [] }) {
  if (isSuperAdmin) return;
  if (!assignedCompanyIds.includes(String(companyId))) {
    throw new FpoBranchMappingError(
      'Cross-company access denied for this FPO Branch Mapping.',
      'FORBIDDEN',
      403
    );
  }
}

export async function getMappingLookups({
  companyId = '',
  isSuperAdmin = false,
  assignedCompanyIds = [],
} = {}) {
  const fpoFilter = { status: 'active' };
  const companyFilter = { status: 'active' };
  const branchFilter = { status: 'active' };

  if (!isSuperAdmin) {
    fpoFilter.$or = [{ company: null }, { company: { $in: assignedCompanyIds } }];
    companyFilter._id = { $in: assignedCompanyIds };
    branchFilter.company = { $in: assignedCompanyIds };
  }

  if (companyId) {
    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      throw new FpoBranchMappingError('Invalid companyId filter.', 'INVALID_COMPANY_ID', 400);
    }
    assertTenantCompanyAccess(companyId, { isSuperAdmin, assignedCompanyIds });
    branchFilter.company = new mongoose.Types.ObjectId(companyId);
  }

  const [fpos, companies, branches, activePrimaryRows] = await Promise.all([
    Fpo.find(fpoFilter)
      .select('fpoCode fpoName status company')
      .sort({ fpoCode: 1 })
      .lean(),
    Company.find(companyFilter)
      .select('name code status')
      .sort({ name: 1 })
      .lean(),
    Branch.find(branchFilter)
      .select('code name company city district state status')
      .sort({ code: 1 })
      .lean(),
    FpoBranchMapping.find({ status: 'active' })
      .select('fpo_id is_primary')
      .lean(),
  ]);

  const activeCountByFpo = new Map();
  const hasPrimaryByFpo = new Set();
  for (const row of activePrimaryRows) {
    const k = String(row.fpo_id);
    activeCountByFpo.set(k, (activeCountByFpo.get(k) || 0) + 1);
    if (row.is_primary) hasPrimaryByFpo.add(k);
  }

  return {
    fpos: fpos.map((f) => ({
      _id: f._id,
      fpoCode: f.fpoCode,
      fpoName: f.fpoName,
      company: f.company || null,
      activeMappingCount: activeCountByFpo.get(String(f._id)) || 0,
      hasPrimaryBranch: hasPrimaryByFpo.has(String(f._id)),
    })),
    companies,
    branches: branches.map((b) => ({
      _id: b._id,
      code: b.code,
      name: b.name,
      company: b.company,
      city: b.city || b.district || '',
      state: b.state || '',
    })),
  };
}

export async function listFpoBranchMappings({
  search = '',
  fpoId = '',
  companyId = '',
  branchId = '',
  status = '',
  isPrimary = '',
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
      throw new FpoBranchMappingError('Invalid fpoId filter.', 'INVALID_ID', 400);
    }
    andFilters.push({ fpo_id: new mongoose.Types.ObjectId(fpoId) });
  }
  if (companyId) {
    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      throw new FpoBranchMappingError('Invalid companyId filter.', 'INVALID_ID', 400);
    }
    assertTenantCompanyAccess(companyId, { isSuperAdmin, assignedCompanyIds });
    andFilters.push({ company_id: new mongoose.Types.ObjectId(companyId) });
  }
  if (branchId) {
    if (!mongoose.Types.ObjectId.isValid(branchId)) {
      throw new FpoBranchMappingError('Invalid branchId filter.', 'INVALID_ID', 400);
    }
    andFilters.push({ branch_id: new mongoose.Types.ObjectId(branchId) });
  }

  const normalizedStatus = String(status || '').trim().toLowerCase();
  if (['active', 'inactive'].includes(normalizedStatus)) {
    andFilters.push({ status: normalizedStatus });
  }

  if (isPrimary === 'true' || isPrimary === true) {
    andFilters.push({ is_primary: true });
  } else if (isPrimary === 'false' || isPrimary === false) {
    andFilters.push({ is_primary: false });
  }

  const cleanedSearch = String(search || '').trim();
  if (cleanedSearch) {
    const rx = new RegExp(escapeRegex(cleanedSearch), 'i');
    const [matchingFpos, matchingBranches] = await Promise.all([
      Fpo.find({ $or: [{ fpoCode: rx }, { fpoName: rx }] }).select('_id').lean(),
      Branch.find({ $or: [{ code: rx }, { name: rx }] }).select('_id').lean(),
    ]);
    andFilters.push({
      $or: [
        { mapping_id: rx },
        { fpo_id: { $in: matchingFpos.map((f) => f._id) } },
        { branch_id: { $in: matchingBranches.map((b) => b._id) } },
      ],
    });
  }

  const query = andFilters.length > 0 ? { $and: andFilters } : {};
  const baseTenant = Object.keys(tenantQuery).length > 0 ? tenantQuery : {};

  const [rows, total, activeCount, inactiveCount, primaryFpoIds] = await Promise.all([
    FpoBranchMapping.find(query)
      .populate('fpo_id', 'fpoCode fpoName status')
      .populate('company_id', 'name code status')
      .populate('branch_id', 'code name city district state status')
      .sort({ status: 1, is_primary: -1, createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    FpoBranchMapping.countDocuments(query),
    FpoBranchMapping.countDocuments({ ...baseTenant, status: 'active' }),
    FpoBranchMapping.countDocuments({ ...baseTenant, status: 'inactive' }),
    FpoBranchMapping.distinct('fpo_id', { ...baseTenant, status: 'active', is_primary: true }),
  ]);

  return {
    mappings: rows.map(formatMappingDto),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
    summary: {
      activeCount,
      inactiveCount,
      fposWithPrimaryCount: primaryFpoIds.length,
    },
  };
}

export async function getFpoBranchMappingById(
  id,
  { isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new FpoBranchMappingError('Invalid mapping identifier.', 'INVALID_ID', 400);
  }
  const doc = await FpoBranchMapping.findById(id)
    .populate('fpo_id', 'fpoCode fpoName status')
    .populate('company_id', 'name code status')
    .populate('branch_id', 'code name city district state status')
    .lean();

  if (!doc) {
    throw new FpoBranchMappingError('FPO Branch Mapping record not found.', 'NOT_FOUND', 404);
  }
  assertTenantCompanyAccess(doc.company_id?._id || doc.company_id, { isSuperAdmin, assignedCompanyIds });
  return formatMappingDto(doc);
}

export async function getFpoBranchMappingHistory({
  fpoId = '',
  branchId = '',
  page = 1,
  limit = 50,
  isSuperAdmin = false,
  assignedCompanyIds = [],
} = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
  const skip = (safePage - 1) * safeLimit;

  const andFilters = [];
  const tenantQuery = buildTenantQuery({ isSuperAdmin, assignedCompanyIds });
  if (Object.keys(tenantQuery).length > 0) andFilters.push(tenantQuery);

  if (fpoId) {
    if (!mongoose.Types.ObjectId.isValid(fpoId)) {
      throw new FpoBranchMappingError('Invalid fpoId filter.', 'INVALID_ID', 400);
    }
    andFilters.push({ fpo_id: new mongoose.Types.ObjectId(fpoId) });
  }
  if (branchId) {
    if (!mongoose.Types.ObjectId.isValid(branchId)) {
      throw new FpoBranchMappingError('Invalid branchId filter.', 'INVALID_ID', 400);
    }
    andFilters.push({ branch_id: new mongoose.Types.ObjectId(branchId) });
  }

  const query = andFilters.length > 0 ? { $and: andFilters } : {};
  const mappingRows = await FpoBranchMapping.find(query)
    .populate('fpo_id', 'fpoCode fpoName status')
    .populate('company_id', 'name code status')
    .populate('branch_id', 'code name city district state status')
    .sort({ updatedAt: -1, createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean();

  const auditFilter = {
    action: {
      $in: [
        'FPO_BRANCH_MAPPED',
        'FPO_BRANCH_MAPPING_UPDATED',
        'FPO_BRANCH_MAPPING_DISABLED',
        'FPO_PRIMARY_BRANCH_CHANGED',
      ],
    },
  };
  if (!isSuperAdmin) {
    auditFilter.company = { $in: assignedCompanyIds };
  }
  if (fpoId) {
    auditFilter['details.fpo_id'] = new mongoose.Types.ObjectId(fpoId);
  }
  if (branchId) {
    auditFilter['details.branch_id'] = new mongoose.Types.ObjectId(branchId);
  }

  const [total, auditLogs] = await Promise.all([
    FpoBranchMapping.countDocuments(query),
    AuditLog.find(auditFilter)
      .populate('performedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  ]);

  return {
    history: mappingRows.map(formatMappingDto),
    auditLogs: auditLogs.map((log) => ({
      _id: log._id,
      action: log.action,
      actor: log.performedBy ? { name: log.performedBy.name, email: log.performedBy.email } : null,
      details: log.details,
      createdAt: log.createdAt,
    })),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function createFpoBranchMapping(
  rawInput,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const fpoId = String(input.fpo_id || input.fpoId || '').trim();
  const companyId = String(input.company_id || input.companyId || '').trim();
  const branchId = String(input.branch_id || input.branchId || '').trim();
  const requestedPrimary = Boolean(input.is_primary ?? input.isPrimary ?? false);
  const notes = String(input.notes || '').trim().slice(0, 300);

  if (!mongoose.Types.ObjectId.isValid(fpoId)) {
    throw new FpoBranchMappingError('Valid fpo_id is required.', 'VALIDATION_ERROR', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    throw new FpoBranchMappingError('Valid company_id is required.', 'VALIDATION_ERROR', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    throw new FpoBranchMappingError('Valid branch_id is required.', 'VALIDATION_ERROR', 400);
  }

  assertTenantCompanyAccess(companyId, { isSuperAdmin, assignedCompanyIds });

  const effectiveFrom = parseValidDate(input.effective_from || input.effectiveFrom, 'Effective From date');
  let effectiveTo = null;
  if (input.effective_to || input.effectiveTo) {
    effectiveTo = parseValidDate(input.effective_to || input.effectiveTo, 'Effective To date');
    if (effectiveTo.getTime() < effectiveFrom.getTime()) {
      throw new FpoBranchMappingError(
        'Effective To date must be on or after Effective From date.',
        'INVALID_DATE_RANGE',
        400
      );
    }
  }

  return withFpoLock(fpoId, async () => {
    const [fpo, company, branch] = await Promise.all([
      Fpo.findById(fpoId).lean(),
      Company.findById(companyId).lean(),
      Branch.findById(branchId).lean(),
    ]);

    if (!fpo) {
      throw new FpoBranchMappingError('Selected FPO does not exist.', 'FPO_NOT_FOUND', 404);
    }
    if (fpo.status !== 'active') {
      throw new FpoBranchMappingError('Cannot map a branch to an inactive FPO.', 'FPO_INACTIVE', 400);
    }
    if (!company) {
      throw new FpoBranchMappingError('Selected Company does not exist.', 'COMPANY_NOT_FOUND', 404);
    }
    if (company.status !== 'active') {
      throw new FpoBranchMappingError('Cannot create mapping for an inactive Company.', 'COMPANY_INACTIVE', 400);
    }
    if (!branch) {
      throw new FpoBranchMappingError('Selected Branch does not exist.', 'BRANCH_NOT_FOUND', 404);
    }
    if (branch.status !== 'active') {
      throw new FpoBranchMappingError('Cannot map an inactive Branch to an FPO.', 'BRANCH_INACTIVE', 400);
    }

    // Strict cross-company prevention (never touch legacy Branch.fpoId)
    if (String(branch.company) !== String(company._id)) {
      throw new FpoBranchMappingError(
        'Cross-company mapping denied: Selected Branch does not belong to the selected Company.',
        'CROSS_COMPANY_MAPPING',
        400
      );
    }
    if (fpo.company && String(fpo.company) !== String(company._id)) {
      throw new FpoBranchMappingError(
        'Cross-company mapping denied: Selected FPO is scoped to a different Company.',
        'CROSS_COMPANY_MAPPING',
        400
      );
    }

    // Duplicate active mapping guard
    const existingActivePair = await FpoBranchMapping.findOne({
      fpo_id: fpo._id,
      branch_id: branch._id,
      status: 'active',
    }).lean();
    if (existingActivePair) {
      throw new FpoBranchMappingError(
        `Branch "${branch.name}" (${branch.code}) is already actively mapped to FPO "${fpo.fpoName}".`,
        'DUPLICATE_ACTIVE_MAPPING',
        409
      );
    }

    // Active Primary Branch invariant
    const existingPrimary = await FpoBranchMapping.findOne({
      fpo_id: fpo._id,
      status: 'active',
      is_primary: true,
    }).lean();

    if (!existingPrimary && !requestedPrimary) {
      throw new FpoBranchMappingError(
        'The first active branch mapping for an active FPO must be marked as the Primary Branch.',
        'PRIMARY_BRANCH_REQUIRED',
        400
      );
    }

    const mappingId = await allocateNextMappingId();
    let createdDoc = null;
    let demotedPrevPrimary = false;

    try {
      createdDoc = await runWithTransactionOrRollback(
        async (session) => {
          const opts = session ? { session } : {};
          if (existingPrimary && requestedPrimary) {
            await FpoBranchMapping.updateOne(
              { _id: existingPrimary._id, status: 'active', is_primary: true },
              { $set: { is_primary: false, updated_by: actorUserId || null } },
              opts
            );
            demotedPrevPrimary = true;
          }

          const docs = await FpoBranchMapping.create(
            [
              {
                mapping_id: mappingId,
                fpo_id: fpo._id,
                company_id: company._id,
                branch_id: branch._id,
                is_primary: requestedPrimary,
                status: 'active',
                effective_from: effectiveFrom,
                effective_to: effectiveTo,
                notes,
                created_by: actorUserId || null,
                updated_by: actorUserId || null,
              },
            ],
            opts
          );
          return docs[0];
        },
        async () => {
          if (demotedPrevPrimary && existingPrimary) {
            await FpoBranchMapping.updateOne(
              { _id: existingPrimary._id },
              { $set: { is_primary: true, updated_by: existingPrimary.updated_by || null } }
            );
          }
        }
      );
    } catch (err) {
      throw mapMongoDuplicateKeyError(err);
    }

    await AuditLog.create({
      action: 'FPO_BRANCH_MAPPED',
      performedBy: actorUserId || null,
      company: company._id,
      details: {
        mapping_id: createdDoc.mapping_id,
        fpo_id: fpo._id,
        fpoCode: fpo.fpoCode,
        branch_id: branch._id,
        branchCode: branch.code,
        is_primary: createdDoc.is_primary,
        previousPrimaryMappingId: demotedPrevPrimary ? existingPrimary?.mapping_id : null,
      },
      ipAddress,
    });

    if (demotedPrevPrimary && existingPrimary) {
      await AuditLog.create({
        action: 'FPO_PRIMARY_BRANCH_CHANGED',
        performedBy: actorUserId || null,
        company: company._id,
        details: {
          fpo_id: fpo._id,
          fpoCode: fpo.fpoCode,
          previousPrimaryMappingId: existingPrimary.mapping_id,
          newPrimaryMappingId: createdDoc.mapping_id,
          branch_id: branch._id,
          branchCode: branch.code,
        },
        ipAddress,
      });
    }

    return getFpoBranchMappingById(createdDoc._id, { isSuperAdmin: true });
  });
}

export async function updateFpoBranchMapping(
  id,
  rawInput,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new FpoBranchMappingError('Invalid mapping identifier.', 'INVALID_ID', 400);
  }

  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const existing = await FpoBranchMapping.findById(id);
  if (!existing) {
    throw new FpoBranchMappingError('FPO Branch Mapping record not found.', 'NOT_FOUND', 404);
  }
  assertTenantCompanyAccess(existing.company_id, { isSuperAdmin, assignedCompanyIds });

  if (existing.status !== 'active') {
    throw new FpoBranchMappingError(
      'Inactive historical mappings cannot be edited. Create a new mapping instead.',
      'MAPPING_INACTIVE',
      400
    );
  }

  // Immutable keys guard
  for (const [immutableKey, currentVal] of [
    ['mapping_id', existing.mapping_id],
    ['fpo_id', String(existing.fpo_id)],
    ['company_id', String(existing.company_id)],
    ['branch_id', String(existing.branch_id)],
  ]) {
    if (
      input[immutableKey] !== undefined &&
      String(input[immutableKey]).trim() !== '' &&
      String(input[immutableKey]).trim().toUpperCase() !== String(currentVal).toUpperCase()
    ) {
      throw new FpoBranchMappingError(
        `Field "${immutableKey}" is immutable. Disable and create a new mapping to reassign.`,
        'IMMUTABLE_FIELD',
        400
      );
    }
  }

  const nextEffectiveFrom =
    input.effective_from !== undefined || input.effectiveFrom !== undefined
      ? parseValidDate(input.effective_from ?? input.effectiveFrom, 'Effective From date')
      : existing.effective_from;

  let nextEffectiveTo = existing.effective_to;
  if (input.effective_to !== undefined || input.effectiveTo !== undefined) {
    const rawTo = input.effective_to ?? input.effectiveTo;
    nextEffectiveTo = rawTo ? parseValidDate(rawTo, 'Effective To date') : null;
  }
  if (nextEffectiveTo && nextEffectiveTo.getTime() < nextEffectiveFrom.getTime()) {
    throw new FpoBranchMappingError(
      'Effective To date must be on or after Effective From date.',
      'INVALID_DATE_RANGE',
      400
    );
  }

  const nextNotes =
    input.notes !== undefined ? String(input.notes || '').trim().slice(0, 300) : existing.notes;

  existing.effective_from = nextEffectiveFrom;
  existing.effective_to = nextEffectiveTo;
  existing.notes = nextNotes;
  existing.updated_by = actorUserId || null;
  await existing.save();

  await AuditLog.create({
    action: 'FPO_BRANCH_MAPPING_UPDATED',
    performedBy: actorUserId || null,
    company: existing.company_id,
    details: {
      mapping_id: existing.mapping_id,
      fpo_id: existing.fpo_id,
      branch_id: existing.branch_id,
      effective_from: existing.effective_from,
      effective_to: existing.effective_to,
    },
    ipAddress,
  });

  // If caller explicitly asked to promote this mapping to primary, delegate to atomic helper
  if (input.is_primary === true && !existing.is_primary) {
    return setPrimaryFpoBranchMapping(existing._id, {
      actorUserId,
      ipAddress,
      isSuperAdmin,
      assignedCompanyIds,
    });
  }

  return getFpoBranchMappingById(existing._id, { isSuperAdmin: true });
}

export async function setPrimaryFpoBranchMapping(
  id,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new FpoBranchMappingError('Invalid mapping identifier.', 'INVALID_ID', 400);
  }

  const snapshot = await FpoBranchMapping.findById(id).lean();
  if (!snapshot) {
    throw new FpoBranchMappingError('FPO Branch Mapping record not found.', 'NOT_FOUND', 404);
  }
  assertTenantCompanyAccess(snapshot.company_id, { isSuperAdmin, assignedCompanyIds });

  if (snapshot.status !== 'active') {
    throw new FpoBranchMappingError(
      'Only an active mapping can be set as the Primary Branch.',
      'MAPPING_INACTIVE',
      400
    );
  }

  return withFpoLock(snapshot.fpo_id, async () => {
    const target = await FpoBranchMapping.findById(id).lean();
    if (!target || target.status !== 'active') {
      throw new FpoBranchMappingError('Target mapping is no longer active.', 'MAPPING_INACTIVE', 400);
    }
    if (target.is_primary) {
      return getFpoBranchMappingById(target._id, { isSuperAdmin: true });
    }

    const prevPrimary = await FpoBranchMapping.findOne({
      fpo_id: target.fpo_id,
      status: 'active',
      is_primary: true,
    }).lean();

    let demotedPrev = false;
    try {
      await runWithTransactionOrRollback(
        async (session) => {
          const opts = session ? { session } : {};
          if (prevPrimary) {
            await FpoBranchMapping.updateOne(
              { _id: prevPrimary._id, status: 'active', is_primary: true },
              { $set: { is_primary: false, updated_by: actorUserId || null } },
              opts
            );
            demotedPrev = true;
          }
          const promoteRes = await FpoBranchMapping.updateOne(
            { _id: target._id, status: 'active' },
            { $set: { is_primary: true, updated_by: actorUserId || null } },
            opts
          );
          if (promoteRes.matchedCount !== 1) {
            throw new FpoBranchMappingError('Failed to promote target mapping to Primary Branch.', 'CONCURRENCY_CONFLICT', 409);
          }
        },
        async () => {
          if (demotedPrev && prevPrimary) {
            await FpoBranchMapping.updateOne(
              { _id: prevPrimary._id, status: 'active' },
              { $set: { is_primary: true, updated_by: prevPrimary.updated_by || null } }
            );
          }
        }
      );
    } catch (err) {
      throw mapMongoDuplicateKeyError(err);
    }

    await AuditLog.create({
      action: 'FPO_PRIMARY_BRANCH_CHANGED',
      performedBy: actorUserId || null,
      company: target.company_id,
      details: {
        fpo_id: target.fpo_id,
        previousPrimaryMappingId: prevPrimary?.mapping_id || null,
        newPrimaryMappingId: target.mapping_id,
        branch_id: target.branch_id,
      },
      ipAddress,
    });

    return getFpoBranchMappingById(target._id, { isSuperAdmin: true });
  });
}

export async function disableFpoBranchMapping(
  id,
  rawInput = {},
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new FpoBranchMappingError('Invalid mapping identifier.', 'INVALID_ID', 400);
  }

  const snapshot = await FpoBranchMapping.findById(id).lean();
  if (!snapshot) {
    throw new FpoBranchMappingError('FPO Branch Mapping record not found.', 'NOT_FOUND', 404);
  }
  assertTenantCompanyAccess(snapshot.company_id, { isSuperAdmin, assignedCompanyIds });

  if (snapshot.status === 'inactive') {
    throw new FpoBranchMappingError('This mapping is already inactive.', 'ALREADY_INACTIVE', 400);
  }

  const replacementMappingId = String(
    rawInput?.replacementMappingId || rawInput?.replacement_mapping_id || ''
  ).trim();

  return withFpoLock(snapshot.fpo_id, async () => {
    const target = await FpoBranchMapping.findById(id).lean();
    if (!target || target.status === 'inactive') {
      throw new FpoBranchMappingError('This mapping is already inactive.', 'ALREADY_INACTIVE', 400);
    }

    // Approved Branch Reassignment Policy (Phase 3): never auto-delete or reassign linked villages
    const linkedActiveVillagesCount = await Village.countDocuments({
      fpo_id: target.fpo_id,
      branch_id: target.branch_id,
      status: 'active',
    });
    if (linkedActiveVillagesCount > 0) {
      throw new FpoBranchMappingError(
        `Warning: ${linkedActiveVillagesCount} active village(s) are currently linked to this FPO Branch Mapping. Reassign those villages to another active branch before disabling this mapping.`,
        'ACTIVE_VILLAGES_LINKED',
        409,
        { linkedActiveVillagesCount }
      );
    }

    const effectiveTo = rawInput?.effective_to || rawInput?.effectiveTo
      ? parseValidDate(rawInput.effective_to || rawInput.effectiveTo, 'Effective To date')
      : target.effective_to || new Date();

    if (effectiveTo.getTime() < new Date(target.effective_from).getTime()) {
      throw new FpoBranchMappingError(
        'Effective To date must be on or after Effective From date.',
        'INVALID_DATE_RANGE',
        400
      );
    }

    let replacementDoc = null;
    if (target.is_primary) {
      if (!replacementMappingId) {
        throw new FpoBranchMappingError(
          'Cannot deactivate the current Primary Branch without selecting a replacement active Primary Branch.',
          'PRIMARY_BRANCH_REPLACEMENT_REQUIRED',
          409
        );
      }
      if (!mongoose.Types.ObjectId.isValid(replacementMappingId)) {
        throw new FpoBranchMappingError('Invalid replacementMappingId.', 'INVALID_ID', 400);
      }
      if (replacementMappingId === String(target._id)) {
        throw new FpoBranchMappingError(
          'Replacement Primary Branch cannot be the same mapping being disabled.',
          'INVALID_REPLACEMENT',
          400
        );
      }
      replacementDoc = await FpoBranchMapping.findById(replacementMappingId).lean();
      if (!replacementDoc || replacementDoc.status !== 'active') {
        throw new FpoBranchMappingError(
          'Selected replacement mapping must be active.',
          'INVALID_REPLACEMENT',
          400
        );
      }
      if (String(replacementDoc.fpo_id) !== String(target.fpo_id)) {
        throw new FpoBranchMappingError(
          'Replacement Primary Branch must belong to the same FPO.',
          'INVALID_REPLACEMENT',
          400
        );
      }
    }

    let disabledTarget = false;
    try {
      await runWithTransactionOrRollback(
        async (session) => {
          const opts = session ? { session } : {};
          await FpoBranchMapping.updateOne(
            { _id: target._id, status: 'active' },
            {
              $set: {
                status: 'inactive',
                is_primary: false,
                effective_to: effectiveTo,
                updated_by: actorUserId || null,
              },
            },
            opts
          );
          disabledTarget = true;

          if (replacementDoc) {
            const promoteRes = await FpoBranchMapping.updateOne(
              { _id: replacementDoc._id, status: 'active' },
              { $set: { is_primary: true, updated_by: actorUserId || null } },
              opts
            );
            if (promoteRes.matchedCount !== 1) {
              throw new FpoBranchMappingError(
                'Failed to promote replacement Primary Branch.',
                'CONCURRENCY_CONFLICT',
                409
              );
            }
          }
        },
        async () => {
          if (disabledTarget) {
            await FpoBranchMapping.updateOne(
              { _id: target._id },
              {
                $set: {
                  status: 'active',
                  is_primary: target.is_primary,
                  effective_to: target.effective_to || null,
                  updated_by: target.updated_by || null,
                },
              }
            );
          }
        }
      );
    } catch (err) {
      throw mapMongoDuplicateKeyError(err);
    }

    await AuditLog.create({
      action: 'FPO_BRANCH_MAPPING_DISABLED',
      performedBy: actorUserId || null,
      company: target.company_id,
      details: {
        mapping_id: target.mapping_id,
        fpo_id: target.fpo_id,
        branch_id: target.branch_id,
        was_primary: target.is_primary,
        replacementPrimaryMappingId: replacementDoc?.mapping_id || null,
        effective_to: effectiveTo,
      },
      ipAddress,
    });

    if (replacementDoc) {
      await AuditLog.create({
        action: 'FPO_PRIMARY_BRANCH_CHANGED',
        performedBy: actorUserId || null,
        company: target.company_id,
        details: {
          fpo_id: target.fpo_id,
          previousPrimaryMappingId: target.mapping_id,
          newPrimaryMappingId: replacementDoc.mapping_id,
          branch_id: replacementDoc.branch_id,
        },
        ipAddress,
      });
    }

    return getFpoBranchMappingById(target._id, { isSuperAdmin: true });
  });
}

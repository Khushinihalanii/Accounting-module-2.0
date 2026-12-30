import mongoose from 'mongoose';
import BroilerShedMaintenance, { MAINTENANCE_TYPES } from '../models/BroilerShedMaintenance.js';
import BroilerMember from '../models/BroilerMember.js';
import BroilerMemberShed, { ROOF_TYPES, FLOOR_TYPES, EB_PHASES, WATER_SOURCES } from '../models/BroilerMemberShed.js';
import Branch from '../models/Branch.js';
import Employee from '../models/Employee.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { escapeRegex } from '../utils/regex.js';
import { assertDocumentBranchAccess } from '../utils/branchAccess.js';
import { authorizeNewBranch, readableBranchFilter } from '../utils/broilerBranchScope.js';

function err(message, code = 'VALIDATION_ERROR', statusCode = 400, details = null) {
  const e = new Error(message);
  e.code = code;
  e.statusCode = statusCode;
  if (details) e.details = details;
  return e;
}

const trimStr = (v) => (v === undefined || v === null ? '' : String(v).trim());
const round2 = (n) => Math.round(n * 100) / 100;
const toOid = (id, label = 'ID') => {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    throw err(`Invalid ${label}.`, 'INVALID_ID', 400);
  }
  return new mongoose.Types.ObjectId(id);
};

/** `withMember` also checks the Member's current branch, because approval changes the Member and the sheds. */
async function assertMaintenanceAccess(req, cId, id, actionLabel, { withMember = false } = {}) {
  const doc = await BroilerShedMaintenance.findOne({ _id: toOid(id, 'Maintenance ID'), companyId: cId })
    .select('branchId memberId')
    .lean();
  if (!doc) throw err('Shed Maintenance record not found.', 'NOT_FOUND', 404);
  assertDocumentBranchAccess(req, doc.branchId, actionLabel);
  if (withMember) {
    const member = await BroilerMember.findOne({ _id: doc.memberId, companyId: cId }).select('branchId').lean();
    if (member) assertDocumentBranchAccess(req, member.branchId, actionLabel);
  }
}

const POPULATE_SPEC = [
  { path: 'branchId', select: 'name code' },
  { path: 'memberId', select: 'memberCode memberName farmStatus farmCapacitySqFt status branchId' },
  { path: 'approvedByEmployeeId', select: 'employeeCode fullName designation' },
  { path: 'createdBy', select: 'name email' },
  { path: 'submittedBy', select: 'name email' },
  { path: 'approvedBy', select: 'name email' },
  { path: 'rejectedBy', select: 'name email' },
];

export async function getNextMaintenanceCode(companyId) {
  const cId = toOid(companyId, 'Company ID');
  const res = await previewNextCode({
    companyId: cId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BroilerShedMaintenance,
    model: BroilerShedMaintenance,
  });
  return res.code;
}

export async function getMaintenanceOptions(companyId, branchId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const memberFilter = { companyId: cId, status: 'Active' };
  if (branchId) toOid(branchId, 'Branch ID');
  const branchScope = await readableBranchFilter(req, cId, branchId);
  if (branchScope !== undefined) memberFilter.branchId = branchScope;
  const allowedBranches = await readableBranchFilter(req, cId);

  const [branches, members, employees] = await Promise.all([
    Branch.find({ company: cId, ...(allowedBranches === undefined ? {} : { _id: allowedBranches }) }).select('_id name code').sort({ name: 1 }).lean(),
    BroilerMember.find(memberFilter).select('_id memberCode memberName branchId farmStatus farmCapacitySqFt').sort({ memberName: 1 }).lean(),
    Employee.find({ companyId: cId }).select('_id employeeCode fullName designation').sort({ fullName: 1 }).lean(),
  ]);

  const mIds = members.map((m) => m._id);
  const sheds = mIds.length
    ? await BroilerMemberShed.find({ companyId: cId, memberId: { $in: mIds }, status: { $ne: 'Inactive' } })
        .select('_id memberId shedCode shedName shedType roofType floorType ebPhase waterSource phValue waterTanks lengthFt widthFt shedAreaSqFt')
        .lean()
    : [];

  const shedsByMember = new Map();
  for (const sh of sheds) {
    const k = String(sh.memberId);
    if (!shedsByMember.has(k)) shedsByMember.set(k, []);
    shedsByMember.get(k).push(sh);
  }

  return {
    branches,
    employees,
    members: members.map((m) => {
      const mSheds = shedsByMember.get(String(m._id)) || [];
      const registeredCap = round2(mSheds.reduce((sum, s) => sum + (Number(s.shedAreaSqFt) || 0), 0));
      return {
        ...m,
        registeredShedCapacity: registeredCap,
        sheds: mSheds,
      };
    }),
    maintenanceTypes: MAINTENANCE_TYPES,
    roofTypes: ROOF_TYPES,
    floorTypes: FLOOR_TYPES,
    ebPhases: EB_PHASES,
    waterSources: WATER_SOURCES,
    shedTypes: ['Deep Litter', 'Semi-Closed', 'EC', 'Other'],
  };
}

function validateShedEntries(rawEntries = []) {
  if (!Array.isArray(rawEntries)) throw err('shedEntries must be an array.');
  const clean = [];
  for (const row of rawEntries) {
    const shedName = trimStr(row.shedName);
    if (!shedName) throw err('Each shed entry requires a Shed Name.');
    const lengthFt = Number(row.lengthFt);
    const breadthFt = Number(row.breadthFt ?? row.widthFt);
    if (!Number.isFinite(lengthFt) || lengthFt <= 0) throw err(`Invalid Length for shed "${shedName}".`);
    if (!Number.isFinite(breadthFt) || breadthFt <= 0) throw err(`Invalid Breadth for shed "${shedName}".`);
    const phRaw = row.phValue === '' || row.phValue === null || row.phValue === undefined ? null : Number(row.phValue);
    if (phRaw !== null && (!Number.isFinite(phRaw) || phRaw < 0 || phRaw > 14)) {
      throw err(`pH Value for shed "${shedName}" must be between 0 and 14.`);
    }
    const waterTanks = row.waterTanks === '' || row.waterTanks === null || row.waterTanks === undefined ? 0 : Number(row.waterTanks);
    if (!Number.isInteger(waterTanks) || waterTanks < 0) {
      throw err(`Water Tanks for shed "${shedName}" must be a non-negative integer.`);
    }
    const roofType = trimStr(row.roofType);
    const floorType = trimStr(row.floorType);
    const ebPhase = trimStr(row.ebPhase);
    const waterSource = trimStr(row.waterSource);
    if (roofType && !ROOF_TYPES.includes(roofType)) throw err('Invalid Roof Type.');
    if (floorType && !FLOOR_TYPES.includes(floorType)) throw err('Invalid Floor Type.');
    if (ebPhase && !EB_PHASES.includes(ebPhase)) throw err('Invalid EB Phase.');
    if (waterSource && !WATER_SOURCES.includes(waterSource)) throw err('Invalid Water Source.');

    const shedAreaSqFt = round2(lengthFt * breadthFt); // Independently derived on server!
    clean.push({
      shedId: row.shedId && mongoose.Types.ObjectId.isValid(String(row.shedId)) ? new mongoose.Types.ObjectId(row.shedId) : null,
      shedCode: trimStr(row.shedCode),
      shedName,
      roofType,
      floorType,
      ebPhase,
      waterSource,
      phValue: phRaw,
      waterTanks,
      shedType: ['Deep Litter', 'Semi-Closed', 'EC', 'Other'].includes(row.shedType) ? row.shedType : 'Deep Litter',
      lengthFt,
      breadthFt,
      shedAreaSqFt,
    });
  }
  return clean;
}

async function buildAndValidateDraft(cId, payload, existing = null, req) {
  const pick = (k, d = null) => (payload[k] !== undefined ? payload[k] : existing ? existing[k] : d);

  const docDateRaw = pick('documentDate', null);
  if (!docDateRaw) throw err('Document Date is required.');
  const documentDate = new Date(docDateRaw);
  if (Number.isNaN(documentDate.getTime())) throw err('Invalid Document Date.');

  const branchId = toOid(pick('branchId'), 'Branch ID');
  const memberId = toOid(pick('memberId'), 'Member ID');
  const maintenanceType = trimStr(pick('maintenanceType', ''));
  if (!maintenanceType || !MAINTENANCE_TYPES.includes(maintenanceType)) {
    throw err(`Maintenance Type must be one of: ${MAINTENANCE_TYPES.join(', ')}.`);
  }

  const [branch, member] = await Promise.all([
    Branch.findOne({ _id: branchId, company: cId }).select('_id name').lean(),
    BroilerMember.findOne({ _id: memberId, companyId: cId }).lean(),
  ]);
  if (!branch) throw err('Selected Branch does not belong to this company.', 'VALIDATION_ERROR', 400);
  if (!member) throw err('Selected Member does not belong to this company.', 'VALIDATION_ERROR', 400);
  if (String(existing?.branchId || '') !== String(branchId)) await authorizeNewBranch(req, cId, branchId);
  assertDocumentBranchAccess(req, member.branchId, 'create Shed Maintenance for');

  let approvedByEmployeeId = null;
  if (pick('approvedByEmployeeId', null)) {
    approvedByEmployeeId = toOid(pick('approvedByEmployeeId'), 'Approved By Employee ID');
    if (!(await Employee.exists({ _id: approvedByEmployeeId, companyId: cId }))) {
      throw err('Approved By Employee does not belong to this company.', 'VALIDATION_ERROR', 400);
    }
  }

  const shedEntries = validateShedEntries(pick('shedEntries', []));
  if (shedEntries.length === 0) throw err('At least one shed entry is required.');

  // Verify any linked shedId belongs to this company & member
  const linkedIds = shedEntries.map((s) => s.shedId).filter(Boolean);
  if (linkedIds.length) {
    const validCnt = await BroilerMemberShed.countDocuments({ _id: { $in: linkedIds }, companyId: cId, memberId });
    if (validCnt !== new Set(linkedIds.map(String)).size) {
      throw err('One or more linked Sheds do not belong to this Member/Company.', 'VALIDATION_ERROR', 400);
    }
  }

  // Server-calculated totals (NEVER trust frontend-submitted totals!)
  const regSheds = await BroilerMemberShed.find({ companyId: cId, memberId, status: { $ne: 'Inactive' } }).select('shedAreaSqFt').lean();
  const sumExistingSheds = round2(regSheds.reduce((sum, s) => sum + (Number(s.shedAreaSqFt) || 0), 0));
  const existingFarmCapacity = round2(Math.max(Number(member.farmCapacitySqFt) || 0, sumExistingSheds));
  const totalShedCapacity = round2(shedEntries.reduce((sum, s) => sum + s.shedAreaSqFt, 0));

  const rawChange = pick('capacityChange', null);
  let capacityChange = rawChange === null || rawChange === '' ? round2(Math.max(0, totalShedCapacity - existingFarmCapacity)) : Number(rawChange);
  if (!Number.isFinite(capacityChange) || capacityChange < 0) {
    throw err('Capacity Change must be a non-negative number.');
  }
  capacityChange = round2(capacityChange);
  const revisedFarmCapacity = round2(Math.max(existingFarmCapacity + capacityChange, totalShedCapacity));

  return {
    branchId,
    memberId,
    memberCodeSnapshot: member.memberCode,
    memberNameSnapshot: member.memberName,
    documentDate,
    approvedByEmployeeId,
    maintenanceType,
    farmStatusSnapshot: member.farmStatus || 'Active',
    existingFarmCapacity,
    capacityChange,
    revisedFarmCapacity,
    totalShedCapacity,
    shedEntries,
    remarks: trimStr(pick('remarks', '')),
  };
}

export async function listMaintenances(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  const branchScope = await readableBranchFilter(req, cId, query.branchId);
  if (branchScope !== undefined) filter.branchId = branchScope;
  if (query.status) filter.status = query.status;
  const s = trimStr(query.search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ documentNumber: rx }, { memberCodeSnapshot: rx }, { memberNameSnapshot: rx }];
  }
  const items = await BroilerShedMaintenance.find(filter).populate(POPULATE_SPEC).sort({ createdAt: -1 }).lean();
  return { items, total: items.length };
}

/** The saved record, for a user who may read its branch. */
export async function readMaintenance(companyId, id, req) {
  await assertMaintenanceAccess(req, toOid(companyId, 'Company ID'), id, 'view Shed Maintenance for');
  return getMaintenanceById(companyId, id);
}

export async function getMaintenanceById(companyId, id) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerShedMaintenance.findOne({ _id: toOid(id, 'Maintenance ID'), companyId: cId }).populate(POPULATE_SPEC).lean();
  if (!doc) throw err('Shed Maintenance record not found.', 'NOT_FOUND', 404);
  return doc;
}

export async function createMaintenance(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const data = await buildAndValidateDraft(cId, payload, null, req);
  const saved = await saveWithCodeRetry(
    async (documentNumber) =>
      new BroilerShedMaintenance({
        companyId: cId,
        documentNumber,
        ...data,
        status: 'Draft',
        history: [{ action: 'CREATED', fromStatus: '', toStatus: 'Draft', actorId: userId || null, note: 'Draft maintenance created.' }],
        createdBy: userId || null,
        updatedBy: userId || null,
      }).save(),
    () => allocateNextCode({ companyId: cId, branchId: null, ...MASTER_CODE_CONFIG.BroilerShedMaintenance, model: BroilerShedMaintenance })
  );
  return getMaintenanceById(companyId, saved._id);
}

export async function updateMaintenance(companyId, id, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertMaintenanceAccess(req, cId, id, 'update Shed Maintenance for');
  const existing = await BroilerShedMaintenance.findOne({ _id: toOid(id, 'Maintenance ID'), companyId: cId });
  if (!existing) throw err('Shed Maintenance record not found.', 'NOT_FOUND', 404);
  if (existing.status !== 'Draft') {
    throw err(`Cannot edit maintenance in "${existing.status}" status.`, 'INVALID_STATUS', 409);
  }
  const data = await buildAndValidateDraft(cId, payload, existing, req);
  Object.assign(existing, data, { updatedBy: userId || null });
  existing.history.push({ action: 'UPDATED', fromStatus: 'Draft', toStatus: 'Draft', actorId: userId || null, note: 'Draft updated.' });
  await existing.save();
  return getMaintenanceById(companyId, existing._id);
}

export async function submitMaintenance(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertMaintenanceAccess(req, cId, id, 'submit Shed Maintenance for');
  const mId = toOid(id, 'Maintenance ID');
  const updated = await BroilerShedMaintenance.findOneAndUpdate(
    { _id: mId, companyId: cId, status: 'Draft' },
    {
      $set: { status: 'Pending Approval', submittedBy: userId || null, submittedAt: new Date(), updatedBy: userId || null },
      $push: { history: { action: 'SUBMITTED', fromStatus: 'Draft', toStatus: 'Pending Approval', actorId: userId || null, note: 'Submitted for approval.' } },
    },
    { new: true }
  );
  if (!updated) {
    const exists = await BroilerShedMaintenance.findOne({ _id: mId, companyId: cId }).select('status').lean();
    if (!exists) throw err('Shed Maintenance record not found.', 'NOT_FOUND', 404);
    throw err(`Cannot submit maintenance in "${exists.status}" status.`, 'INVALID_STATUS', 409);
  }
  return getMaintenanceById(companyId, mId);
}

export async function approveMaintenance(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertMaintenanceAccess(req, cId, id, 'approve Shed Maintenance for', { withMember: true });
  const mId = toOid(id, 'Maintenance ID');

  // Maker-checker check before atomic transition
  const current = await BroilerShedMaintenance.findOne({ _id: mId, companyId: cId }).lean();
  if (!current) throw err('Shed Maintenance record not found.', 'NOT_FOUND', 404);
  if (!['Submitted', 'Pending Approval'].includes(current.status)) {
    throw err(`Cannot approve maintenance in "${current.status}" status.`, 'INVALID_STATUS', 409);
  }
  if (current.createdBy && userId && String(current.createdBy) === String(userId)) {
    throw err('Maker-checker violation: creator cannot approve their own maintenance request.', 'SELF_APPROVAL_FORBIDDEN', 403);
  }

  const updated = await BroilerShedMaintenance.findOneAndUpdate(
    { _id: mId, companyId: cId, status: { $in: ['Submitted', 'Pending Approval'] } },
    {
      $set: { status: 'Approved', approvedBy: userId || null, approvedAt: new Date(), updatedBy: userId || null },
      $push: { history: { action: 'APPROVED', fromStatus: current.status, toStatus: 'Approved', actorId: userId || null, note: `Approved; revised farm capacity ${current.revisedFarmCapacity} sq.ft.` } },
    },
    { new: true }
  );
  if (!updated) throw err('Maintenance request was already processed.', 'INVALID_STATUS', 409);

  // Update Member farm capacity & existing linked Shed records (never create duplicate shed masters!)
  await BroilerMember.updateOne(
    { _id: current.memberId, companyId: cId },
    { $set: { farmCapacitySqFt: current.revisedFarmCapacity, updatedBy: userId || null } }
  );
  for (const entry of current.shedEntries || []) {
    if (entry.shedId) {
      await BroilerMemberShed.updateOne(
        { _id: entry.shedId, companyId: cId, memberId: current.memberId },
        {
          $set: {
            roofType: entry.roofType,
            floorType: entry.floorType,
            ebPhase: entry.ebPhase,
            waterSource: entry.waterSource,
            phValue: entry.phValue,
            waterTanks: entry.waterTanks,
            shedType: entry.shedType,
            lengthFt: entry.lengthFt,
            widthFt: entry.breadthFt,
            shedAreaSqFt: entry.shedAreaSqFt,
            updatedBy: userId || null,
          },
        }
      );
    }
  }

  return getMaintenanceById(companyId, mId);
}

export async function rejectMaintenance(companyId, id, reason, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertMaintenanceAccess(req, cId, id, 'reject Shed Maintenance for');
  const mId = toOid(id, 'Maintenance ID');
  const cleanReason = trimStr(reason);
  if (!cleanReason) throw err('Rejection reason is required.', 'VALIDATION_ERROR', 400);

  const updated = await BroilerShedMaintenance.findOneAndUpdate(
    { _id: mId, companyId: cId, status: { $in: ['Submitted', 'Pending Approval'] } },
    {
      $set: { status: 'Rejected', rejectedBy: userId || null, rejectedAt: new Date(), rejectionReason: cleanReason, updatedBy: userId || null },
      $push: { history: { action: 'REJECTED', fromStatus: 'Pending Approval', toStatus: 'Rejected', actorId: userId || null, note: cleanReason } },
    },
    { new: true }
  );
  if (!updated) {
    const exists = await BroilerShedMaintenance.findOne({ _id: mId, companyId: cId }).select('status').lean();
    if (!exists) throw err('Shed Maintenance record not found.', 'NOT_FOUND', 404);
    throw err(`Cannot reject maintenance in "${exists.status}" status.`, 'INVALID_STATUS', 409);
  }
  return getMaintenanceById(companyId, mId);
}

export async function getMaintenanceHistory(companyId, id, req) {
  const doc = await readMaintenance(companyId, id, req);
  return { documentNumber: doc.documentNumber, status: doc.status, history: doc.history || [] };
}

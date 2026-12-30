import mongoose from 'mongoose';
import BroilerMemberTransfer from '../models/BroilerMemberTransfer.js';
import BroilerMember from '../models/BroilerMember.js';
import BroilerMemberShed from '../models/BroilerMemberShed.js';
import Branch from '../models/Branch.js';
import Fpo from '../models/Fpo.js';
import { VillageMaster } from '../models/VillageMaster.js';
import Employee from '../models/Employee.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { escapeRegex } from '../utils/regex.js';
import { assertDocumentBranchAccess, canAccessBranchId, validateCompanyBranch } from '../utils/branchAccess.js';
import { authorizeNewBranch, readableBranchFilter } from '../utils/broilerBranchScope.js';

function err(message, code = 'VALIDATION_ERROR', statusCode = 400, details = null) {
  const e = new Error(message);
  e.code = code;
  e.statusCode = statusCode;
  if (details) e.details = details;
  return e;
}

const trimStr = (v) => (v === undefined || v === null ? '' : String(v).trim());
const toOid = (id, label = 'ID') => {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    throw err(`Invalid ${label}.`, 'INVALID_ID', 400);
  }
  return new mongoose.Types.ObjectId(id);
};

/** Both branches of a transfer may read it; only the sending branch may change it. */
async function assertTransferAccess(req, cId, id, { branches, actionLabel }) {
  const doc = await BroilerMemberTransfer.findOne({ _id: toOid(id, 'Transfer ID'), companyId: cId })
    .select('fromBranchId toBranchId')
    .lean();
  if (!doc) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
  if (branches === 'either') {
    if (!canAccessBranchId(req, doc.toBranchId)) assertDocumentBranchAccess(req, doc.fromBranchId, actionLabel);
    return;
  }
  assertDocumentBranchAccess(req, doc.fromBranchId, actionLabel);
  if (branches === 'both') assertDocumentBranchAccess(req, doc.toBranchId, actionLabel);
}

const OPEN_STATUSES = ['Draft', 'Submitted', 'Pending Approval', 'Approved'];

const POPULATE_SPEC = [
  { path: 'memberId', select: 'memberCode memberName mobile farmStatus farmCapacitySqFt status branchId fpoId villageId supervisorId' },
  { path: 'fromBranchId', select: 'name code' },
  { path: 'toBranchId', select: 'name code' },
  { path: 'fromFpoId', select: 'fpoCode fpoName' },
  { path: 'toFpoId', select: 'fpoCode fpoName' },
  { path: 'fromVillageId', select: 'villageCode villageName' },
  { path: 'toVillageId', select: 'villageCode villageName' },
  { path: 'previousSupervisorId', select: 'employeeCode fullName' },
  { path: 'newSupervisorId', select: 'employeeCode fullName' },
  { path: 'createdBy', select: 'name email' },
  { path: 'submittedBy', select: 'name email' },
  { path: 'approvedBy', select: 'name email' },
  { path: 'rejectedBy', select: 'name email' },
  { path: 'executedBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' },
];

export async function getNextTransferCode(companyId) {
  const cId = toOid(companyId, 'Company ID');
  const res = await previewNextCode({
    companyId: cId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BroilerMemberTransfer,
    model: BroilerMemberTransfer,
  });
  return res.code;
}

export async function getMemberTransferOptions(companyId, fromBranchId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const memberFilter = { companyId: cId, status: 'Active' };
  if (fromBranchId) toOid(fromBranchId, 'From Branch ID');
  const branchScope = await readableBranchFilter(req, cId, fromBranchId);
  if (branchScope !== undefined) memberFilter.branchId = branchScope;

  const [branches, fpos, villages, employees, members] = await Promise.all([
    Branch.find({ company: cId }).select('_id name code').sort({ name: 1 }).lean(),
    Fpo.find({ status: 'active' }).select('_id fpoCode fpoName').sort({ fpoCode: 1 }).lean(),
    VillageMaster.find({ status: 'active' }).select('_id villageCode villageName fpoId').sort({ villageCode: 1 }).lean(),
    Employee.find({ companyId: cId }).select('_id employeeCode fullName designation').sort({ fullName: 1 }).lean(),
    BroilerMember.find(memberFilter)
      .select('_id memberCode memberName branchId fpoId villageId supervisorId farmStatus farmCapacitySqFt status')
      .populate('branchId', 'name code')
      .populate('fpoId', 'fpoCode fpoName')
      .populate('villageId', 'villageCode villageName')
      .populate('supervisorId', 'employeeCode fullName')
      .sort({ memberName: 1 })
      .lean(),
  ]);

  const mIds = members.map((m) => m._id);
  const shedCounts = mIds.length
    ? await BroilerMemberShed.aggregate([
        { $match: { companyId: cId, memberId: { $in: mIds }, status: { $ne: 'Inactive' } } },
        { $group: { _id: '$memberId', count: { $sum: 1 } } },
      ])
    : [];
  const countMap = new Map(shedCounts.map((s) => [String(s._id), s.count]));

  return {
    // A Member can be sent to any branch of the company, but only from a branch this user may access
    branches,
    fromBranches: branches.filter((b) => canAccessBranchId(req, b._id)),
    fpos,
    villages,
    employees,
    members: members.map((m) => ({
      ...m,
      numberOfSheds: countMap.get(String(m._id)) || 0,
      lastBatchPerformance: {
        available: false,
        sourceBatchRef: '',
        calculatedAt: null,
        message: 'No completed batch performance available (Phase 2 BroilerBatch pending).',
        metrics: null,
      },
      ledgerBalance: {
        available: false,
        sourceLedgerRef: '',
        calculatedAt: null,
        message: 'Member sub-ledger balance unavailable (Phase 5 integration pending).',
        amount: null,
        balanceType: '',
      },
    })),
  };
}

export async function listMemberTransfers(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  if (query.transferStatus) filter.transferStatus = query.transferStatus;
  if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
  const branchScope = await readableBranchFilter(req, cId, query.branchId);
  if (branchScope !== undefined) {
    filter.$or = [{ fromBranchId: branchScope }, { toBranchId: branchScope }];
  }
  if (query.fromDate || query.toDate) {
    filter.documentDate = {};
    if (query.fromDate) {
      const fd = new Date(query.fromDate);
      if (!Number.isNaN(fd.getTime())) filter.documentDate.$gte = fd;
    }
    if (query.toDate) {
      const td = new Date(query.toDate);
      if (!Number.isNaN(td.getTime())) filter.documentDate.$lte = td;
    }
    if (!Object.keys(filter.documentDate).length) delete filter.documentDate;
  }
  const s = trimStr(query.search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    const searchCond = [{ documentNumber: rx }, { memberCodeSnapshot: rx }, { memberNameSnapshot: rx }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
      delete filter.$or;
    } else {
      filter.$or = searchCond;
    }
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    BroilerMemberTransfer.find(filter)
      .populate(POPULATE_SPEC)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    BroilerMemberTransfer.countDocuments(filter),
  ]);

  return {
    items,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

/** The saved transfer, for a user who may read either of its branches. */
export async function readMemberTransfer(companyId, id, req) {
  await assertTransferAccess(req, toOid(companyId, 'Company ID'), id, { branches: 'either', actionLabel: 'view Member Transfers for' });
  return getMemberTransferById(companyId, id);
}

export async function getMemberTransferById(companyId, id) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerMemberTransfer.findOne({ _id: toOid(id, 'Transfer ID'), companyId: cId })
    .populate(POPULATE_SPEC)
    .lean();
  if (!doc) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
  return doc;
}

async function validateDraftPayload(cId, payload, existing = null, req) {
  const pick = (k, d = null) => (payload[k] !== undefined ? payload[k] : existing ? existing[k] : d);

  const memberId = toOid(pick('memberId'), 'Member ID');
  const fromBranchId = toOid(pick('fromBranchId'), 'From Branch ID');
  const toBranchId = toOid(pick('toBranchId'), 'To Branch ID');
  const transferReason = trimStr(pick('transferReason', ''));

  if (String(fromBranchId) === String(toBranchId)) {
    throw err('From Branch and To Branch cannot be the same.', 'VALIDATION_ERROR', 400);
  }
  if (!transferReason) throw err('Transfer Reason is required.', 'VALIDATION_ERROR', 400);

  const docDateRaw = pick('documentDate', null);
  const documentDate = docDateRaw ? new Date(docDateRaw) : new Date();
  if (Number.isNaN(documentDate.getTime())) throw err('Invalid Document Date.', 'VALIDATION_ERROR', 400);

  const [member, fromBranch, toBranch] = await Promise.all([
    BroilerMember.findOne({ _id: memberId, companyId: cId }).lean(),
    Branch.findOne({ _id: fromBranchId, company: cId }).select('_id name').lean(),
    Branch.findOne({ _id: toBranchId, company: cId }).select('_id name').lean(),
  ]);
  if (!member) throw err('Member not found in this company.', 'VALIDATION_ERROR', 400);
  if (member.status !== 'Active') throw err('Inactive or blocked Member cannot be transferred.', 'VALIDATION_ERROR', 400);
  if (!fromBranch) throw err('From Branch does not belong to this company.', 'VALIDATION_ERROR', 400);
  if (!toBranch) throw err('To Branch does not belong to this company.', 'VALIDATION_ERROR', 400);
  await authorizeNewBranch(req, cId, fromBranchId, { requireActive: false });
  await validateCompanyBranch(cId, toBranchId, { requireActive: true });
  if (String(member.branchId) !== String(fromBranchId)) {
    throw err('Selected Member does not currently belong to the specified From Branch.', 'VALIDATION_ERROR', 400);
  }

  let toFpoId = null;
  if (pick('toFpoId', null)) {
    toFpoId = toOid(pick('toFpoId'), 'To FPO ID');
    if (!(await Fpo.exists({ _id: toFpoId, status: 'active' }))) {
      throw err('Destination FPO does not exist or is inactive.', 'VALIDATION_ERROR', 400);
    }
  }
  let toVillageId = null;
  if (pick('toVillageId', null)) {
    toVillageId = toOid(pick('toVillageId'), 'To Village ID');
    if (!(await VillageMaster.exists({ _id: toVillageId, status: 'active' }))) {
      throw err('Destination Village does not exist or is inactive.', 'VALIDATION_ERROR', 400);
    }
  }
  let newSupervisorId = null;
  if (pick('newSupervisorId', null)) {
    newSupervisorId = toOid(pick('newSupervisorId'), 'New Supervisor ID');
    if (!(await Employee.exists({ _id: newSupervisorId, companyId: cId }))) {
      throw err('New Supervisor does not belong to this company.', 'VALIDATION_ERROR', 400);
    }
  }

  // Prevent duplicate open transfer request for the same Member
  const dupFilter = { companyId: cId, memberId, transferStatus: { $in: OPEN_STATUSES } };
  if (existing) dupFilter._id = { $ne: existing._id };
  const dup = await BroilerMemberTransfer.findOne(dupFilter).select('_id documentNumber transferStatus').lean();
  if (dup) {
    throw err(
      `An open transfer (${dup.documentNumber} - ${dup.transferStatus}) already exists for this Member.`,
      'DUPLICATE_TRANSFER',
      409
    );
  }

  const numberOfShedsSnapshot = await BroilerMemberShed.countDocuments({
    companyId: cId, memberId, status: { $ne: 'Inactive' },
  });

  return {
    documentDate,
    memberId,
    memberCodeSnapshot: member.memberCode,
    memberNameSnapshot: member.memberName,
    fromBranchId,
    toBranchId,
    fromFpoId: member.fpoId || null,
    toFpoId,
    fromVillageId: member.villageId || null,
    toVillageId,
    fromLine: trimStr(pick('fromLine', '')),
    toLine: trimStr(pick('toLine', '')),
    previousSupervisorId: member.supervisorId || null,
    newSupervisorId,
    farmStatusSnapshot: member.farmStatus || 'Active',
    farmCapacitySnapshot: member.farmCapacitySqFt || 0,
    numberOfShedsSnapshot,
    transferReason,
  };
}

export async function createMemberTransfer(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const data = await validateDraftPayload(cId, payload, null, req);

  const saved = await saveWithCodeRetry(
    async (documentNumber) =>
      new BroilerMemberTransfer({
        companyId: cId,
        documentNumber,
        ...data,
        transferStatus: 'Draft',
        approvalStatus: 'Not Applicable',
        history: [{
          action: 'CREATED',
          fromStatus: '',
          toStatus: 'Draft',
          actorId: userId || null,
          note: 'Member Transfer draft created (Member master unchanged).',
        }],
        createdBy: userId || null,
        updatedBy: userId || null,
      }).save(),
    () => allocateNextCode({ companyId: cId, branchId: null, ...MASTER_CODE_CONFIG.BroilerMemberTransfer, model: BroilerMemberTransfer })
  );

  return getMemberTransferById(companyId, saved._id);
}

export async function updateMemberTransfer(companyId, id, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertTransferAccess(req, cId, id, { branches: 'from', actionLabel: 'update Member Transfers for' });
  const existing = await BroilerMemberTransfer.findOne({ _id: toOid(id, 'Transfer ID'), companyId: cId });
  if (!existing) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
  if (existing.transferStatus !== 'Draft') {
    throw err(`Cannot edit transfer in "${existing.transferStatus}" status. Only Draft transfers are editable.`, 'INVALID_STATUS', 409);
  }
  const data = await validateDraftPayload(cId, payload, existing, req);
  Object.assign(existing, data, { updatedBy: userId || null });
  existing.history.push({
    action: 'UPDATED',
    fromStatus: 'Draft',
    toStatus: 'Draft',
    actorId: userId || null,
    note: 'Draft updated.',
  });
  await existing.save();
  return getMemberTransferById(companyId, existing._id);
}

export async function submitMemberTransfer(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertTransferAccess(req, cId, id, { branches: 'from', actionLabel: 'submit Member Transfers for' });
  const tId = toOid(id, 'Transfer ID');
  const updated = await BroilerMemberTransfer.findOneAndUpdate(
    { _id: tId, companyId: cId, transferStatus: 'Draft' },
    {
      $set: {
        transferStatus: 'Pending Approval',
        approvalStatus: 'Pending',
        submittedBy: userId || null,
        submittedAt: new Date(),
        updatedBy: userId || null,
      },
      $push: {
        history: {
          action: 'SUBMITTED',
          fromStatus: 'Draft',
          toStatus: 'Pending Approval',
          actorId: userId || null,
          note: 'Submitted for approval.',
        },
      },
    },
    { new: true }
  );
  if (!updated) {
    const exists = await BroilerMemberTransfer.findOne({ _id: tId, companyId: cId }).select('transferStatus').lean();
    if (!exists) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
    throw err(`Cannot submit transfer in "${exists.transferStatus}" status.`, 'INVALID_STATUS', 409);
  }
  return getMemberTransferById(companyId, tId);
}

export async function approveAndExecuteTransfer(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  // Approval moves the Member from one branch into the other, so it needs access to both
  await assertTransferAccess(req, cId, id, { branches: 'both', actionLabel: 'approve Member Transfers for' });
  const tId = toOid(id, 'Transfer ID');

  // Atomic conditional transition guards against concurrent double-approval / double-execution
  const doc = await BroilerMemberTransfer.findOneAndUpdate(
    { _id: tId, companyId: cId, transferStatus: { $in: ['Submitted', 'Pending Approval'] } },
    {
      $set: {
        transferStatus: 'Executed',
        approvalStatus: 'Approved',
        approvedBy: userId || null,
        approvedAt: new Date(),
        executedBy: userId || null,
        executedAt: new Date(),
        updatedBy: userId || null,
      },
      $push: {
        history: {
          action: 'APPROVED_AND_EXECUTED',
          fromStatus: 'Pending Approval',
          toStatus: 'Executed',
          actorId: userId || null,
          note: 'Approved and executed. Administrative Member mapping updated; no journal voucher or stock movement created.',
        },
      },
    },
    { new: true }
  );

  if (!doc) {
    const exists = await BroilerMemberTransfer.findOne({ _id: tId, companyId: cId }).select('transferStatus').lean();
    if (!exists) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
    throw err(`Cannot approve/execute transfer in "${exists.transferStatus}" status.`, 'INVALID_STATUS', 409);
  }

  // Update Member administrative branch/FPO/village/supervisor only (no ledger/stock/batch rewrite!)
  const memberUpdate = { branchId: doc.toBranchId, updatedBy: userId || null };
  if (doc.toFpoId) memberUpdate.fpoId = doc.toFpoId;
  if (doc.toVillageId) memberUpdate.villageId = doc.toVillageId;
  if (doc.newSupervisorId) memberUpdate.supervisorId = doc.newSupervisorId;

  await BroilerMember.updateOne({ _id: doc.memberId, companyId: cId }, { $set: memberUpdate });
  return getMemberTransferById(companyId, tId);
}

export async function rejectMemberTransfer(companyId, id, reason, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertTransferAccess(req, cId, id, { branches: 'either', actionLabel: 'reject Member Transfers for' });
  const tId = toOid(id, 'Transfer ID');
  const cleanReason = trimStr(reason);
  if (!cleanReason) throw err('Rejection reason is required.', 'VALIDATION_ERROR', 400);

  const updated = await BroilerMemberTransfer.findOneAndUpdate(
    { _id: tId, companyId: cId, transferStatus: { $in: ['Submitted', 'Pending Approval'] } },
    {
      $set: {
        transferStatus: 'Rejected',
        approvalStatus: 'Rejected',
        rejectedBy: userId || null,
        rejectedAt: new Date(),
        rejectionReason: cleanReason,
        updatedBy: userId || null,
      },
      $push: {
        history: {
          action: 'REJECTED',
          fromStatus: 'Pending Approval',
          toStatus: 'Rejected',
          actorId: userId || null,
          note: cleanReason,
        },
      },
    },
    { new: true }
  );
  if (!updated) {
    const exists = await BroilerMemberTransfer.findOne({ _id: tId, companyId: cId }).select('transferStatus').lean();
    if (!exists) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
    throw err(`Cannot reject transfer in "${exists.transferStatus}" status.`, 'INVALID_STATUS', 409);
  }
  return getMemberTransferById(companyId, tId);
}

export async function cancelMemberTransfer(companyId, id, reason, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  await assertTransferAccess(req, cId, id, { branches: 'from', actionLabel: 'cancel Member Transfers for' });
  const tId = toOid(id, 'Transfer ID');
  const cleanReason = trimStr(reason);

  const updated = await BroilerMemberTransfer.findOneAndUpdate(
    { _id: tId, companyId: cId, transferStatus: { $in: ['Draft', 'Submitted', 'Pending Approval'] } },
    {
      $set: {
        transferStatus: 'Cancelled',
        approvalStatus: 'Not Applicable',
        cancelledBy: userId || null,
        cancelledAt: new Date(),
        cancellationReason: cleanReason || 'Cancelled by authorized user.',
        updatedBy: userId || null,
      },
      $push: {
        history: {
          action: 'CANCELLED',
          fromStatus: 'Open',
          toStatus: 'Cancelled',
          actorId: userId || null,
          note: cleanReason || 'Cancelled.',
        },
      },
    },
    { new: true }
  );
  if (!updated) {
    const exists = await BroilerMemberTransfer.findOne({ _id: tId, companyId: cId }).select('transferStatus').lean();
    if (!exists) throw err('Member Transfer not found.', 'NOT_FOUND', 404);
    throw err(`Cannot cancel transfer in "${exists.transferStatus}" status.`, 'INVALID_STATUS', 409);
  }
  return getMemberTransferById(companyId, tId);
}

export async function getMemberTransferHistory(companyId, id, req) {
  const doc = await readMemberTransfer(companyId, id, req);
  return { documentNumber: doc.documentNumber, transferStatus: doc.transferStatus, history: doc.history || [] };
}

import mongoose from 'mongoose';
import PaymentTerm from '../models/PaymentTerm.js';
import Branch from '../models/Branch.js';
import MasterSequence from '../models/MasterSequence.js';
import { escapeRegex } from '../utils/regex.js';
import { sanitizeScalarFilter, assertScopedRefExists } from '../utils/dto.js';

/**
 * Atomically allocates next payment term code (e.g. TERM-0001)
 */
export async function allocateNextTermCode(companyId) {
  if (!companyId) throw new Error('Company ID is required to allocate term code.');

  const prefix = 'TERM';
  const cId = new mongoose.Types.ObjectId(companyId);

  let seqDoc = await MasterSequence.findOneAndUpdate(
    { companyId: cId, entityType: 'PaymentTerm' },
    { $inc: { currentSequence: 1 }, $setOnInsert: { prefix } },
    { new: true, upsert: true }
  );

  let candidateNum = seqDoc.currentSequence;
  let candidateCode = `${prefix}-${String(candidateNum).padStart(4, '0')}`;

  const exists = await PaymentTerm.findOne({
    companyId: cId,
    termCode: candidateCode,
  });

  if (exists) {
    const allDocs = await PaymentTerm.find(
      { companyId: cId },
      { termCode: 1 }
    ).lean();
    let maxNum = candidateNum;
    for (const doc of allDocs) {
      if (doc.termCode && doc.termCode.startsWith(`${prefix}-`)) {
        const numPart = parseInt(doc.termCode.split('-')[1], 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }

    const nextSeq = maxNum + 1;
    seqDoc = await MasterSequence.findOneAndUpdate(
      { companyId: cId, entityType: 'PaymentTerm' },
      { $set: { currentSequence: nextSeq } },
      { new: true, upsert: true }
    );
    candidateCode = `${prefix}-${String(nextSeq).padStart(4, '0')}`;
  }

  return candidateCode;
}

/**
 * List payment terms with search, filters, pagination
 */
export async function listPaymentTerms(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };

  const andConditions = [];
  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const applicableFilter = sanitizeScalarFilter(query.applicableFor);
  if (applicableFilter && applicableFilter !== 'All') {
    filter.applicableFor = { $in: [applicableFilter, 'Both'] };
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'All' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    andConditions.push({
      $or: [
        { branchId: new mongoose.Types.ObjectId(branchFilter) },
        { branchId: null },
      ],
    });
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    const regex = new RegExp(safeSearch, 'i');
    andConditions.push({
      $or: [
        { termName: regex },
        { termCode: regex },
        { description: regex },
      ],
    });
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 100));
  const skip = (page - 1) * limit;

  const [terms, totalCount] = await Promise.all([
    PaymentTerm.find(filter)
      .populate('branchId', 'name code')
      .sort({ isDefault: -1, createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PaymentTerm.countDocuments(filter),
  ]);

  const [activeCount, inactiveCount] = await Promise.all([
    PaymentTerm.countDocuments({ companyId: cId, status: 'Active' }),
    PaymentTerm.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    paymentTerms: terms,
    total: totalCount,
    page,
    limit,
    totalPages: Math.ceil(totalCount / limit) || 1,
    stats: {
      total: totalCount,
      active: activeCount,
      inactive: inactiveCount,
    },
  };
}

/**
 * Get single payment term by ID
 */
export async function getPaymentTermById(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const term = await PaymentTerm.findOne({ _id: id, companyId: cId })
    .populate('branchId', 'name code')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!term) throw new Error('Payment term not found.');
  return term;
}

/**
 * Create payment term
 */
export async function createPaymentTerm(companyId, data, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);

  if (!data.termName || !data.termName.trim()) {
    throw new Error('Payment term name is required.');
  }

  // Duplicate name check
  const duplicate = await PaymentTerm.findOne({
    companyId: cId,
    termName: new RegExp(`^${escapeRegex(data.termName, 200)}$`, 'i'),
  });
  if (duplicate) {
    throw new Error(`A payment term with the name "${data.termName.trim()}" already exists.`);
  }

  await assertScopedRefExists(Branch, data.branchId, { company: cId }, 'Branch');

  let code = data.termCode?.trim();
  if (!code) {
    code = await allocateNextTermCode(cId);
  } else {
    code = code.toUpperCase();
    const codeDup = await PaymentTerm.findOne({ companyId: cId, termCode: code });
    if (codeDup) {
      throw new Error(`Payment term code "${code}" already exists.`);
    }
  }

  if (data.isDefault) {
    await PaymentTerm.updateMany({ companyId: cId }, { $set: { isDefault: false } });
  }

  const newTerm = new PaymentTerm({
    companyId: cId,
    branchId: data.branchId || null,
    termCode: code,
    termName: data.termName.trim(),
    creditPeriodDays: Number(data.creditPeriodDays) || 0,
    paymentDueDays: Number(data.paymentDueDays) || Number(data.creditPeriodDays) || 0,
    cashDiscountPercentage: Number(data.cashDiscountPercentage) || 0,
    discountEligibilityDays: Number(data.discountEligibilityDays) || 0,
    gracePeriodDays: Number(data.gracePeriodDays) || 0,
    overdueInterestPercentage: Number(data.overdueInterestPercentage) || 0,
    overdueInterestType: data.overdueInterestType || 'None',
    applicableFor: data.applicableFor || 'Both',
    isDefault: Boolean(data.isDefault),
    status: data.status || 'Active',
    description: data.description?.trim() || '',
    createdBy: userId,
    updatedBy: userId,
  });

  await newTerm.save();
  return newTerm;
}

/**
 * Update payment term
 */
export async function updatePaymentTerm(companyId, id, updateData, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const term = await PaymentTerm.findOne({ _id: id, companyId: cId });
  if (!term) throw new Error('Payment term not found.');

  if (updateData.termName && updateData.termName.trim()) {
    const duplicate = await PaymentTerm.findOne({
      companyId: cId,
      _id: { $ne: id },
      termName: new RegExp(`^${escapeRegex(updateData.termName, 200)}$`, 'i'),
    });
    if (duplicate) {
      throw new Error(`A payment term with the name "${updateData.termName.trim()}" already exists.`);
    }
    term.termName = updateData.termName.trim();
  }

  if (updateData.branchId !== undefined) {
    await assertScopedRefExists(Branch, updateData.branchId, { company: cId }, 'Branch');
    term.branchId = updateData.branchId || null;
  }
  if (updateData.creditPeriodDays !== undefined) term.creditPeriodDays = Number(updateData.creditPeriodDays) || 0;
  if (updateData.paymentDueDays !== undefined) term.paymentDueDays = Number(updateData.paymentDueDays) || 0;
  if (updateData.cashDiscountPercentage !== undefined) term.cashDiscountPercentage = Number(updateData.cashDiscountPercentage) || 0;
  if (updateData.discountEligibilityDays !== undefined) term.discountEligibilityDays = Number(updateData.discountEligibilityDays) || 0;
  if (updateData.gracePeriodDays !== undefined) term.gracePeriodDays = Number(updateData.gracePeriodDays) || 0;
  if (updateData.overdueInterestPercentage !== undefined) term.overdueInterestPercentage = Number(updateData.overdueInterestPercentage) || 0;
  if (updateData.overdueInterestType) term.overdueInterestType = updateData.overdueInterestType;
  if (updateData.applicableFor) term.applicableFor = updateData.applicableFor;
  if (updateData.status) term.status = updateData.status;
  if (updateData.description !== undefined) term.description = updateData.description?.trim() || '';

  if (updateData.isDefault) {
    await PaymentTerm.updateMany({ companyId: cId, _id: { $ne: id } }, { $set: { isDefault: false } });
    term.isDefault = true;
  } else if (updateData.isDefault === false) {
    term.isDefault = false;
  }

  term.updatedBy = userId;
  await term.save();
  return term;
}

/**
 * Toggle status
 */
export async function togglePaymentTermStatus(companyId, id, newStatus = null, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const term = await PaymentTerm.findOne({ _id: id, companyId: cId });
  if (!term) throw new Error('Payment term not found.');

  term.status = newStatus || (term.status === 'Active' ? 'Inactive' : 'Active');
  term.updatedBy = userId;
  await term.save();
  return term;
}

/**
 * Delete payment term
 */
export async function deletePaymentTerm(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const term = await PaymentTerm.findOne({ _id: id, companyId: cId });
  if (!term) throw new Error('Payment term not found.');

  if (term.isDefault) {
    throw new Error('Default payment term cannot be deleted. Please mark another term as default first.');
  }

  await PaymentTerm.findByIdAndDelete(id);
  return { success: true, message: `Payment term ${term.termCode} deleted.` };
}

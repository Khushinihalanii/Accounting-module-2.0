import mongoose from 'mongoose';
import OperationalBatch, { BATCH_TYPES } from '../models/OperationalBatch.js';
import Branch from '../models/Branch.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

export async function getNextOperationalBatchCode(companyId, branchId = null) {
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.OperationalBatch,
    model: OperationalBatch,
  });
  return result.code;
}

export async function createOperationalBatch(companyId, data, userId = null) {
  const name = (data.name || '').trim();
  if (!name) {
    const err = new Error('Batch / flock name is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const branchId = data.branch || data.branchId || null;
  let resolvedDivision = data.division || null;
  if (branchId && mongoose.Types.ObjectId.isValid(branchId) && !resolvedDivision) {
    const branchDoc = await Branch.findOne({ _id: branchId, company: companyId }).select('division').lean();
    if (branchDoc?.division) resolvedDivision = branchDoc.division;
  }

  const batchType = BATCH_TYPES.includes(data.batchType) ? data.batchType : 'Broiler Batch';
  const openingQuantity = Math.max(0, Number(data.openingQuantity) || 0);

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const doc = new OperationalBatch({
        company: companyId,
        branch: branchId || null,
        division: resolvedDivision || null,
        code: assignedCode,
        name,
        batchType,
        costCentre: data.costCentre && mongoose.Types.ObjectId.isValid(data.costCentre) ? data.costCentre : null,
        warehouse: data.warehouse && mongoose.Types.ObjectId.isValid(data.warehouse) ? data.warehouse : null,
        startDate: data.startDate ? new Date(data.startDate) : null,
        expectedEndDate: data.expectedEndDate ? new Date(data.expectedEndDate) : null,
        openingQuantity,
        status: ['active', 'closed', 'inactive'].includes(data.status) ? data.status : 'active',
        remarks: (data.remarks || '').trim(),
        createdBy: userId,
        updatedBy: userId,
      });
      return doc.save();
    },
    () =>
      allocateNextCode({
        companyId,
        branchId: branchId || null,
        ...MASTER_CODE_CONFIG.OperationalBatch,
        model: OperationalBatch,
      })
  );

  return getOperationalBatchById(companyId, saved._id);
}

export async function listOperationalBatches(companyId, query = {}) {
  const filter = { company: companyId };
  if (query.status && query.status !== 'all') filter.status = query.status.toLowerCase();
  if (query.batchType && query.batchType !== 'all') filter.batchType = query.batchType;
  const branchFilter = query.branch || query.branchId;
  if (branchFilter && branchFilter !== 'all') filter.branch = branchFilter;

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    filter.$or = [
      { name: { $regex: s, $options: 'i' } },
      { code: { $regex: s, $options: 'i' } },
      { batchType: { $regex: s, $options: 'i' } },
    ];
  }

  const [batches, total, active, closed] = await Promise.all([
    OperationalBatch.find(filter)
      .populate('branch', 'name code city')
      .populate('division', 'name code')
      .populate('costCentre', 'name code')
      .populate('warehouse', 'name code')
      .sort({ createdAt: -1 })
      .lean(),
    OperationalBatch.countDocuments({ company: companyId }),
    OperationalBatch.countDocuments({ company: companyId, status: 'active' }),
    OperationalBatch.countDocuments({ company: companyId, status: 'closed' }),
  ]);

  return { batches, stats: { total, active, closed } };
}

export async function getOperationalBatchById(companyId, batchId) {
  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    const err = new Error('Invalid batch ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const batch = await OperationalBatch.findOne({ _id: batchId, company: companyId })
    .populate('branch', 'name code city')
    .populate('division', 'name code')
    .populate('costCentre', 'name code')
    .populate('warehouse', 'name code')
    .lean();

  if (!batch) {
    const err = new Error('Operational batch / flock not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return batch;
}

export async function updateOperationalBatch(companyId, batchId, data, userId = null) {
  const existing = await getOperationalBatchById(companyId, batchId);
  assertCodeImmutable(existing.code, data.code, 'Operational Batch / Flock');

  const updateFields = { updatedBy: userId };
  if (data.name !== undefined) {
    const nm = (data.name || '').trim();
    if (!nm) {
      const err = new Error('Batch / flock name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    updateFields.name = nm;
  }
  if (data.batchType && BATCH_TYPES.includes(data.batchType)) updateFields.batchType = data.batchType;
  if (data.branch !== undefined || data.branchId !== undefined) {
    updateFields.branch = data.branch || data.branchId || null;
  }
  if (data.division !== undefined) updateFields.division = data.division || null;
  if (data.costCentre !== undefined) {
    updateFields.costCentre =
      data.costCentre && mongoose.Types.ObjectId.isValid(data.costCentre) ? data.costCentre : null;
  }
  if (data.warehouse !== undefined) {
    updateFields.warehouse =
      data.warehouse && mongoose.Types.ObjectId.isValid(data.warehouse) ? data.warehouse : null;
  }
  if (data.startDate !== undefined) updateFields.startDate = data.startDate ? new Date(data.startDate) : null;
  if (data.expectedEndDate !== undefined) {
    updateFields.expectedEndDate = data.expectedEndDate ? new Date(data.expectedEndDate) : null;
  }
  if (data.openingQuantity !== undefined) updateFields.openingQuantity = Math.max(0, Number(data.openingQuantity) || 0);
  if (data.status && ['active', 'closed', 'inactive'].includes(data.status)) updateFields.status = data.status;
  if (data.remarks !== undefined) updateFields.remarks = (data.remarks || '').trim();

  await OperationalBatch.updateOne({ _id: batchId, company: companyId }, { $set: updateFields }, { runValidators: true });
  return getOperationalBatchById(companyId, batchId);
}

export async function deleteOperationalBatch(companyId, batchId) {
  const existing = await getOperationalBatchById(companyId, batchId);
  await OperationalBatch.deleteOne({ _id: batchId, company: companyId });
  return {
    deleted: true,
    message: `Batch / Flock "${existing.name}" (${existing.code}) deleted.`,
    batchId,
  };
}

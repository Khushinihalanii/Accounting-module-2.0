import mongoose from 'mongoose';
import Department from '../models/Department.js';
import Branch from '../models/Branch.js';
import CostCentre from '../models/CostCentre.js';
import MasterSequence from '../models/MasterSequence.js';
import { escapeRegex } from '../utils/regex.js';
import { sanitizeScalarFilter, assertScopedRefExists } from '../utils/dto.js';

/**
 * Atomically allocates next department code (e.g. DEPT-0001)
 */
export async function allocateNextDepartmentCode(companyId) {
  if (!companyId) throw new Error('Company ID is required to allocate department code.');

  const prefix = 'DEPT';
  const cId = new mongoose.Types.ObjectId(companyId);

  let seqDoc = await MasterSequence.findOneAndUpdate(
    { companyId: cId, entityType: 'Department' },
    { $inc: { currentSequence: 1 }, $setOnInsert: { prefix } },
    { new: true, upsert: true }
  );

  let candidateNum = seqDoc.currentSequence;
  let candidateCode = `${prefix}-${String(candidateNum).padStart(4, '0')}`;

  const exists = await Department.findOne({
    companyId: cId,
    departmentCode: candidateCode,
  });

  if (exists) {
    const allDocs = await Department.find(
      { companyId: cId },
      { departmentCode: 1 }
    ).lean();
    let maxNum = candidateNum;
    for (const doc of allDocs) {
      if (doc.departmentCode && doc.departmentCode.startsWith(`${prefix}-`)) {
        const numPart = parseInt(doc.departmentCode.split('-')[1], 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }

    const nextSeq = maxNum + 1;
    seqDoc = await MasterSequence.findOneAndUpdate(
      { companyId: cId, entityType: 'Department' },
      { $set: { currentSequence: nextSeq } },
      { new: true, upsert: true }
    );
    candidateCode = `${prefix}-${String(nextSeq).padStart(4, '0')}`;
  }

  return candidateCode;
}

/**
 * List departments
 */
export async function listDepartments(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'All' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = new mongoose.Types.ObjectId(branchFilter);
  }

  const ccFilter = sanitizeScalarFilter(query.costCentreId);
  if (ccFilter && ccFilter !== 'All' && mongoose.Types.ObjectId.isValid(ccFilter)) {
    filter.costCentreId = new mongoose.Types.ObjectId(ccFilter);
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    const regex = new RegExp(safeSearch, 'i');
    filter.$or = [
      { departmentName: regex },
      { departmentCode: regex },
      { departmentHead: regex },
      { description: regex },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 100));
  const skip = (page - 1) * limit;

  const [departments, totalCount] = await Promise.all([
    Department.find(filter)
      .populate('branchId', 'name code')
      .populate('parentDepartmentId', 'departmentName departmentCode')
      .populate('costCentreId', 'name code')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Department.countDocuments(filter),
  ]);

  const [activeCount, inactiveCount] = await Promise.all([
    Department.countDocuments({ companyId: cId, status: 'Active' }),
    Department.countDocuments({ companyId: cId, status: { $in: ['Inactive', 'Suspended'] } }),
  ]);

  return {
    departments,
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
 * Get single department by ID
 */
export async function getDepartmentById(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const dept = await Department.findOne({ _id: id, companyId: cId })
    .populate('branchId', 'name code')
    .populate('parentDepartmentId', 'departmentName departmentCode')
    .populate('costCentreId', 'name code')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!dept) throw new Error('Department not found.');
  return dept;
}

/**
 * Create department
 */
export async function createDepartment(companyId, data, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);

  if (!data.departmentName || !data.departmentName.trim()) {
    throw new Error('Department name is required.');
  }

  // Duplicate name check
  const duplicate = await Department.findOne({
    companyId: cId,
    departmentName: new RegExp(`^${escapeRegex(data.departmentName, 200)}$`, 'i'),
  });
  if (duplicate) {
    throw new Error(`A department with the name "${data.departmentName.trim()}" already exists.`);
  }

  await assertScopedRefExists(Branch, data.branchId, { company: cId }, 'Branch');
  await assertScopedRefExists(Department, data.parentDepartmentId, { companyId: cId }, 'Parent Department');
  await assertScopedRefExists(CostCentre, data.costCentreId, { company: cId }, 'Cost Centre');

  let code = data.departmentCode?.trim();
  if (!code) {
    code = await allocateNextDepartmentCode(cId);
  } else {
    code = code.toUpperCase();
    const codeDup = await Department.findOne({ companyId: cId, departmentCode: code });
    if (codeDup) {
      throw new Error(`Department code "${code}" already exists.`);
    }
  }

  const newDept = new Department({
    companyId: cId,
    branchId: data.branchId || null,
    departmentCode: code,
    departmentName: data.departmentName.trim(),
    departmentHead: data.departmentHead?.trim() || '',
    parentDepartmentId: data.parentDepartmentId || null,
    costCentreId: data.costCentreId || null,
    status: data.status || 'Active',
    description: data.description?.trim() || '',
    createdBy: userId,
    updatedBy: userId,
  });

  await newDept.save();
  return newDept;
}

/**
 * Update department
 */
export async function updateDepartment(companyId, id, updateData, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const dept = await Department.findOne({ _id: id, companyId: cId });
  if (!dept) throw new Error('Department not found.');

  if (updateData.departmentName && updateData.departmentName.trim()) {
    const duplicate = await Department.findOne({
      companyId: cId,
      _id: { $ne: id },
      departmentName: new RegExp(`^${escapeRegex(updateData.departmentName, 200)}$`, 'i'),
    });
    if (duplicate) {
      throw new Error(`A department with the name "${updateData.departmentName.trim()}" already exists.`);
    }
    dept.departmentName = updateData.departmentName.trim();
  }

  if (updateData.branchId !== undefined) {
    await assertScopedRefExists(Branch, updateData.branchId, { company: cId }, 'Branch');
    dept.branchId = updateData.branchId || null;
  }
  if (updateData.departmentHead !== undefined) dept.departmentHead = updateData.departmentHead?.trim() || '';
  if (updateData.parentDepartmentId !== undefined) {
    if (updateData.parentDepartmentId && String(updateData.parentDepartmentId) === String(id)) {
      throw new Error('A department cannot be its own parent.');
    }
    await assertScopedRefExists(Department, updateData.parentDepartmentId, { companyId: cId }, 'Parent Department');
    dept.parentDepartmentId = updateData.parentDepartmentId || null;
  }
  if (updateData.costCentreId !== undefined) {
    await assertScopedRefExists(CostCentre, updateData.costCentreId, { company: cId }, 'Cost Centre');
    dept.costCentreId = updateData.costCentreId || null;
  }
  if (updateData.status) dept.status = updateData.status;
  if (updateData.description !== undefined) dept.description = updateData.description?.trim() || '';

  dept.updatedBy = userId;
  await dept.save();
  return dept;
}

/**
 * Toggle status
 */
export async function toggleDepartmentStatus(companyId, id, newStatus = null, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const dept = await Department.findOne({ _id: id, companyId: cId });
  if (!dept) throw new Error('Department not found.');

  dept.status = newStatus || (dept.status === 'Active' ? 'Inactive' : 'Active');
  dept.updatedBy = userId;
  await dept.save();
  return dept;
}

/**
 * Delete department
 */
export async function deleteDepartment(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const dept = await Department.findOne({ _id: id, companyId: cId });
  if (!dept) throw new Error('Department not found.');

  // Check if child departments exist
  const hasChildren = await Department.findOne({ companyId: cId, parentDepartmentId: id });
  if (hasChildren) {
    throw new Error('Cannot delete this department because sub-departments are linked to it.');
  }

  await Department.findByIdAndDelete(id);
  return { success: true, message: `Department ${dept.departmentCode} deleted.` };
}

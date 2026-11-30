import mongoose from 'mongoose';
import Employee from '../models/Employee.js';
import Branch from '../models/Branch.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function getNextEmployeeCode(companyId, branchId = null) {
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Employee,
    model: Employee,
  });
  return result.code;
}

export async function createEmployee(companyId, data, userId = null) {
  const fullName = (data.fullName || data.name || '').trim();
  if (!fullName) {
    const err = new Error('Employee full name is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  if (data.email && data.email.trim() && !EMAIL_REGEX.test(data.email.trim())) {
    const err = new Error('Invalid email address format.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const pan = data.pan ? data.pan.trim().toUpperCase() : '';
  if (pan && !PAN_REGEX.test(pan)) {
    const err = new Error('Invalid PAN format. Expected 10 characters (e.g. ABCDE1234F).');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const branchId = data.branch || data.branchId || null;
  let resolvedDivision = data.division || null;

  if (branchId && mongoose.Types.ObjectId.isValid(branchId) && !resolvedDivision) {
    const branchDoc = await Branch.findOne({ _id: branchId, company: companyId }).select('division').lean();
    if (branchDoc?.division) {
      resolvedDivision = branchDoc.division;
    }
  }

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const emp = new Employee({
        company: companyId,
        branch: branchId || null,
        division: resolvedDivision || null,
        code: assignedCode,
        fullName,
        designation: (data.designation || '').trim(),
        department: (data.department || '').trim(),
        email: data.email ? data.email.trim().toLowerCase() : '',
        mobile: (data.mobile || '').trim(),
        joiningDate: data.joiningDate ? new Date(data.joiningDate) : null,
        pan,
        linkedLedger: data.linkedLedger && mongoose.Types.ObjectId.isValid(data.linkedLedger) ? data.linkedLedger : null,
        status: data.status === 'inactive' ? 'inactive' : 'active',
        remarks: (data.remarks || '').trim(),
        createdBy: userId,
        updatedBy: userId,
      });
      return emp.save();
    },
    () =>
      allocateNextCode({
        companyId,
        branchId: branchId || null,
        ...MASTER_CODE_CONFIG.Employee,
        model: Employee,
      })
  );

  return getEmployeeById(companyId, saved._id);
}

export async function listEmployees(companyId, query = {}) {
  const filter = { company: companyId };

  if (query.status && query.status !== 'all') {
    filter.status = query.status.toLowerCase();
  }

  const branchFilter = query.branch || query.branchId;
  if (branchFilter && branchFilter !== 'all') {
    filter.branch = branchFilter;
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    filter.$or = [
      { fullName: { $regex: s, $options: 'i' } },
      { code: { $regex: s, $options: 'i' } },
      { designation: { $regex: s, $options: 'i' } },
      { department: { $regex: s, $options: 'i' } },
      { mobile: { $regex: s, $options: 'i' } },
      { email: { $regex: s, $options: 'i' } },
    ];
  }

  const [employees, total, active, inactive] = await Promise.all([
    Employee.find(filter)
      .populate('branch', 'name code city')
      .populate('division', 'name code')
      .populate('linkedLedger', 'name code')
      .sort({ createdAt: -1 })
      .lean(),
    Employee.countDocuments({ company: companyId }),
    Employee.countDocuments({ company: companyId, status: 'active' }),
    Employee.countDocuments({ company: companyId, status: 'inactive' }),
  ]);

  return {
    employees,
    stats: { total, active, inactive },
  };
}

export async function getEmployeeById(companyId, employeeId) {
  if (!mongoose.Types.ObjectId.isValid(employeeId)) {
    const err = new Error('Invalid employee ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const emp = await Employee.findOne({ _id: employeeId, company: companyId })
    .populate('branch', 'name code city state')
    .populate('division', 'name code')
    .populate('linkedLedger', 'name code accountType')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!emp) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return emp;
}

export async function updateEmployee(companyId, employeeId, data, userId = null) {
  const existing = await getEmployeeById(companyId, employeeId);

  assertCodeImmutable(existing.code, data.code, 'Employee');

  if (data.email !== undefined && data.email.trim() && !EMAIL_REGEX.test(data.email.trim())) {
    const err = new Error('Invalid email address format.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  if (data.pan !== undefined && data.pan.trim() && !PAN_REGEX.test(data.pan.trim().toUpperCase())) {
    const err = new Error('Invalid PAN format. Expected 10 characters (e.g. ABCDE1234F).');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const updateFields = { updatedBy: userId };

  if (data.fullName !== undefined || data.name !== undefined) {
    const fn = (data.fullName ?? data.name ?? '').trim();
    if (!fn) {
      const err = new Error('Employee full name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    updateFields.fullName = fn;
  }
  if (data.designation !== undefined) updateFields.designation = (data.designation || '').trim();
  if (data.department !== undefined) updateFields.department = (data.department || '').trim();
  if (data.email !== undefined) updateFields.email = data.email ? data.email.trim().toLowerCase() : '';
  if (data.mobile !== undefined) updateFields.mobile = (data.mobile || '').trim();
  if (data.joiningDate !== undefined) updateFields.joiningDate = data.joiningDate ? new Date(data.joiningDate) : null;
  if (data.pan !== undefined) updateFields.pan = data.pan ? data.pan.trim().toUpperCase() : '';
  if (data.status && ['active', 'inactive'].includes(data.status)) updateFields.status = data.status;
  if (data.remarks !== undefined) updateFields.remarks = (data.remarks || '').trim();
  if (data.branch !== undefined || data.branchId !== undefined) {
    updateFields.branch = data.branch || data.branchId || null;
  }
  if (data.division !== undefined) updateFields.division = data.division || null;
  if (data.linkedLedger !== undefined) {
    updateFields.linkedLedger =
      data.linkedLedger && mongoose.Types.ObjectId.isValid(data.linkedLedger) ? data.linkedLedger : null;
  }

  // Code is permanently locked and never updated or regenerated
  await Employee.updateOne({ _id: employeeId, company: companyId }, { $set: updateFields }, { runValidators: true });
  return getEmployeeById(companyId, employeeId);
}

export async function toggleEmployeeStatus(companyId, employeeId, userId = null) {
  const existing = await getEmployeeById(companyId, employeeId);
  const nextStatus = existing.status === 'active' ? 'inactive' : 'active';
  await Employee.updateOne({ _id: employeeId, company: companyId }, { $set: { status: nextStatus, updatedBy: userId } });
  return getEmployeeById(companyId, employeeId);
}

export async function deleteEmployee(companyId, employeeId) {
  const existing = await getEmployeeById(companyId, employeeId);
  await Employee.deleteOne({ _id: employeeId, company: companyId });
  return {
    deleted: true,
    message: `Employee "${existing.fullName}" (${existing.code}) deleted.`,
    employeeId,
  };
}

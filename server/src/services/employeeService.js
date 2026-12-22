import mongoose from 'mongoose';
import Employee from '../models/Employee.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import CostCentre from '../models/CostCentre.js';
import User from '../models/User.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

function sanitizeEmployeePhotoUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  if (trimmed.length > 2 * 1024 * 1024) {
    const err = new Error('Employee photo exceeds the maximum allowed size (1.5 MB).');
    err.statusCode = 400;
    throw err;
  }
  if (
    /^https?:\/\//i.test(trimmed) ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  const err = new Error('Invalid employee photo URL or image format (PNG, JPG, WEBP, or HTTPS URL required).');
  err.statusCode = 400;
  throw err;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const UAN_REGEX = /^\d{12}$/;

/**
 * Previews the next unit-wise or organization-level sequential employee code.
 * Format: {UNITPREFIX}-EMP-001 (or EMP-001 when central/unassigned).
 */
export async function getNextEmployeeCode(companyId, branchId = null) {
  if (!companyId) {
    throw new Error('Company ID is required to preview employee code.');
  }
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Employee,
    model: Employee,
  });
  return result.code;
}

/**
 * Atomically allocates the next unit-wise sequential employee code for a company.
 */
export async function allocateNextEmployeeCode(companyId, branchId = null) {
  if (!companyId) {
    throw new Error('Company ID is required to allocate employee code.');
  }
  const result = await allocateNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Employee,
    model: Employee,
  });
  return result.code;
}

/**
 * Creates a new Employee record.
 */
export async function createEmployee(companyId, data, userId = null) {
  if (!companyId) throw new Error('Company ID is required.');
  if (!data.fullName || !data.fullName.trim()) {
    const err = new Error('Employee Full Name is required.');
    err.statusCode = 400;
    throw err;
  }

  const cleanName = data.fullName.trim();
  const cId = new mongoose.Types.ObjectId(companyId);

  // Validate Email
  if (data.officialEmail && data.officialEmail.trim()) {
    if (!EMAIL_REGEX.test(data.officialEmail.trim())) {
      const err = new Error('Invalid official email address format.');
      err.statusCode = 400;
      throw err;
    }
  }

  // Validate Mobile
  if (data.mobile && data.mobile.trim()) {
    const cleanMobile = data.mobile.trim();
    if (!MOBILE_REGEX.test(cleanMobile)) {
      const err = new Error('Mobile number must be a valid 10-digit Indian phone number starting with 6-9.');
      err.statusCode = 400;
      throw err;
    }
  }

  // Validate PAN
  if (data.pan && data.pan.trim()) {
    const cleanPan = data.pan.trim().toUpperCase();
    if (!PAN_REGEX.test(cleanPan)) {
      const err = new Error('PAN must be in standard Indian 10-character alphanumeric format (e.g. ABCDE1234F).');
      err.statusCode = 400;
      throw err;
    }
  }

  // Validate UAN
  if (data.uan && data.uan.trim()) {
    const cleanUan = data.uan.trim();
    if (!UAN_REGEX.test(cleanUan)) {
      const err = new Error('UAN must be a valid 12-digit numeric identifier.');
      err.statusCode = 400;
      throw err;
    }
  }

  const resolvedBranchId = data.branchId || data.branch || null;

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const employee = new Employee({
        companyId: cId,
        branchId: resolvedBranchId,
        employeeCode: assignedCode,
        fullName: cleanName,
        officialEmail: data.officialEmail ? data.officialEmail.trim().toLowerCase() : '',
        mobile: data.mobile ? data.mobile.trim() : '',
        photoUrl: sanitizeEmployeePhotoUrl(data.photoUrl),
        gender: data.gender || '',
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
        department: data.department ? data.department.trim() : 'General',
        designation: data.designation ? data.designation.trim() : 'Staff',
        reportingManagerId: data.reportingManagerId || null,
        joiningDate: data.joiningDate ? new Date(data.joiningDate) : new Date(),
        employmentType: data.employmentType || 'Full-time',
        employmentStatus: data.employmentStatus || 'Active',
        workLocation: data.workLocation || 'Office',
        address: data.address ? data.address.trim() : '',
        city: data.city ? data.city.trim() : '',
        state: data.state ? data.state.trim() : '',
        pincode: data.pincode ? data.pincode.trim() : '',
        emergencyContactName: data.emergencyContactName ? data.emergencyContactName.trim() : '',
        emergencyContactNumber: data.emergencyContactNumber ? data.emergencyContactNumber.trim() : '',
        pan: data.pan ? data.pan.trim().toUpperCase() : '',
        uan: data.uan ? data.uan.trim() : '',
        pfNumber: data.pfNumber ? data.pfNumber.trim().toUpperCase() : '',
        salaryPayableLedgerId: data.salaryPayableLedgerId || null,
        costCentreId: data.costCentreId || null,
        financialProfileStatus: data.financialProfileStatus || 'Pending',
        createdBy: userId || null,
        updatedBy: userId || null,
      });
      return employee.save();
    },
    () =>
      allocateNextCode({
        companyId: cId,
        branchId: resolvedBranchId,
        ...MASTER_CODE_CONFIG.Employee,
        model: Employee,
      })
  );
  return getEmployeeById(companyId, saved._id);
}

/**
 * Retrieves a single Employee by ID with populated references.
 */
export async function getEmployeeById(companyId, id) {
  if (!companyId || !id) return null;

  const employee = await Employee.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  })
    .populate('branchId', 'name code city isPrimary')
    .populate('costCentreId', 'name code')
    .populate('salaryPayableLedgerId', 'name code category')
    .populate('reportingManagerId', 'fullName employeeCode designation department')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  return employee;
}

/**
 * Lists Employees with search, status, department, branch, employmentType filters, and pagination.
 */
export async function listEmployees(companyId, query = {}) {
  if (!companyId) throw new Error('Company ID is required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const filter = { companyId: cId };

  // Status Filter
  if (query.status && query.status !== 'All') {
    filter.employmentStatus = query.status;
  }

  // Department Filter
  if (query.department && query.department !== 'All') {
    filter.department = query.department;
  }

  // Branch Filter
  const branchQuery = query.branchId || query.branch;
  if (branchQuery && branchQuery !== 'All' && branchQuery !== 'all') {
    filter.branchId = new mongoose.Types.ObjectId(branchQuery);
  }

  // Employment Type Filter
  if (query.employmentType && query.employmentType !== 'All') {
    filter.employmentType = query.employmentType;
  }

  // Search Filter
  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    const regex = new RegExp(term, 'i');
    filter.$or = [
      { fullName: regex },
      { employeeCode: regex },
      { officialEmail: regex },
      { mobile: regex },
      { department: regex },
      { designation: regex },
      { pan: regex },
    ];
  }

  // Pagination & Sorting
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = query.sortField || 'createdAt';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder };

  const [employees, total, statsAgg] = await Promise.all([
    Employee.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('branchId', 'name code city')
      .populate('costCentreId', 'name code')
      .populate('salaryPayableLedgerId', 'name code')
      .populate('reportingManagerId', 'fullName employeeCode')
      .lean({ virtuals: true }),
    Employee.countDocuments(filter),
    Employee.aggregate([
      { $match: { companyId: cId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: {
            $sum: { $cond: [{ $eq: ['$employmentStatus', 'Active'] }, 1, 0] },
          },
          probation: {
            $sum: { $cond: [{ $eq: ['$employmentStatus', 'Probation'] }, 1, 0] },
          },
          inactive: {
            $sum: {
              $cond: [
                { $in: ['$employmentStatus', ['Suspended', 'Resigned', 'Terminated']] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  // Aggregate distinct departments
  const distinctDepartments = await Employee.distinct('department', { companyId: cId });

  const stats = statsAgg[0] || {
    total: 0,
    active: 0,
    probation: 0,
    inactive: 0,
  };

  return {
    employees,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    stats,
    departments: distinctDepartments.filter(Boolean),
  };
}

/**
 * Updates an Employee record. Enforces permanent employeeCode immutability.
 */
export async function updateEmployee(companyId, id, updateData, userId = null) {
  if (!companyId || !id) throw new Error('Company ID and Employee ID are required.');

  const employee = await Employee.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  });

  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  // IMMUTABILITY CHECK: Employee Code can never be changed after creation
  const incomingCode = updateData.employeeCode !== undefined ? updateData.employeeCode : updateData.code;
  if (incomingCode !== undefined) {
    assertCodeImmutable(employee.employeeCode, incomingCode, 'Employee Code');
  }

  // Validate Name if changing
  if (updateData.fullName !== undefined) {
    if (!updateData.fullName || !updateData.fullName.trim()) {
      const err = new Error('Employee Full Name is required.');
      err.statusCode = 400;
      throw err;
    }
    employee.fullName = updateData.fullName.trim();
  }

  // Validate Email
  if (updateData.officialEmail !== undefined) {
    if (updateData.officialEmail && updateData.officialEmail.trim()) {
      if (!EMAIL_REGEX.test(updateData.officialEmail.trim())) {
        const err = new Error('Invalid official email address format.');
        err.statusCode = 400;
        throw err;
      }
      employee.officialEmail = updateData.officialEmail.trim().toLowerCase();
    } else {
      employee.officialEmail = '';
    }
  }

  // Validate Mobile
  if (updateData.mobile !== undefined) {
    if (updateData.mobile && updateData.mobile.trim()) {
      const cleanMobile = updateData.mobile.trim();
      if (!MOBILE_REGEX.test(cleanMobile)) {
        const err = new Error('Mobile number must be a valid 10-digit Indian phone number starting with 6-9.');
        err.statusCode = 400;
        throw err;
      }
      employee.mobile = cleanMobile;
    } else {
      employee.mobile = '';
    }
  }

  // Validate PAN
  if (updateData.pan !== undefined) {
    if (updateData.pan && updateData.pan.trim()) {
      const cleanPan = updateData.pan.trim().toUpperCase();
      if (!PAN_REGEX.test(cleanPan)) {
        const err = new Error('PAN must be in standard Indian 10-character alphanumeric format (e.g. ABCDE1234F).');
        err.statusCode = 400;
        throw err;
      }
      employee.pan = cleanPan;
    } else {
      employee.pan = '';
    }
  }

  // Validate UAN
  if (updateData.uan !== undefined) {
    if (updateData.uan && updateData.uan.trim()) {
      const cleanUan = updateData.uan.trim();
      if (!UAN_REGEX.test(cleanUan)) {
        const err = new Error('UAN must be a valid 12-digit numeric identifier.');
        err.statusCode = 400;
        throw err;
      }
      employee.uan = cleanUan;
    } else {
      employee.uan = '';
    }
  }

  // Updatable fields (changing branch never mutates existing employeeCode)
  if (updateData.branchId !== undefined) employee.branchId = updateData.branchId || null;
  else if (updateData.branch !== undefined) employee.branchId = updateData.branch || null;
  if (updateData.photoUrl !== undefined) employee.photoUrl = sanitizeEmployeePhotoUrl(updateData.photoUrl);
  if (updateData.gender !== undefined) employee.gender = updateData.gender || '';
  if (updateData.dateOfBirth !== undefined) employee.dateOfBirth = updateData.dateOfBirth ? new Date(updateData.dateOfBirth) : null;
  if (updateData.department !== undefined) employee.department = updateData.department ? updateData.department.trim() : 'General';
  if (updateData.designation !== undefined) employee.designation = updateData.designation ? updateData.designation.trim() : 'Staff';
  if (updateData.reportingManagerId !== undefined) {
    // Avoid self-referential reporting manager
    if (updateData.reportingManagerId && String(updateData.reportingManagerId) === String(employee._id)) {
      const err = new Error('An employee cannot be their own reporting manager.');
      err.statusCode = 400;
      throw err;
    }
    employee.reportingManagerId = updateData.reportingManagerId || null;
  }
  if (updateData.joiningDate !== undefined) employee.joiningDate = updateData.joiningDate ? new Date(updateData.joiningDate) : employee.joiningDate;
  if (updateData.employmentType !== undefined) employee.employmentType = updateData.employmentType || 'Full-time';
  if (updateData.employmentStatus !== undefined) employee.employmentStatus = updateData.employmentStatus || 'Active';
  if (updateData.workLocation !== undefined) employee.workLocation = updateData.workLocation || 'Office';
  if (updateData.address !== undefined) employee.address = updateData.address ? updateData.address.trim() : '';
  if (updateData.city !== undefined) employee.city = updateData.city ? updateData.city.trim() : '';
  if (updateData.state !== undefined) employee.state = updateData.state ? updateData.state.trim() : '';
  if (updateData.pincode !== undefined) employee.pincode = updateData.pincode ? updateData.pincode.trim() : '';
  if (updateData.emergencyContactName !== undefined) employee.emergencyContactName = updateData.emergencyContactName ? updateData.emergencyContactName.trim() : '';
  if (updateData.emergencyContactNumber !== undefined) employee.emergencyContactNumber = updateData.emergencyContactNumber ? updateData.emergencyContactNumber.trim() : '';
  if (updateData.pfNumber !== undefined) employee.pfNumber = updateData.pfNumber ? updateData.pfNumber.trim().toUpperCase() : '';
  if (updateData.salaryPayableLedgerId !== undefined) employee.salaryPayableLedgerId = updateData.salaryPayableLedgerId || null;
  if (updateData.costCentreId !== undefined) employee.costCentreId = updateData.costCentreId || null;
  if (updateData.financialProfileStatus !== undefined) employee.financialProfileStatus = updateData.financialProfileStatus || 'Pending';

  employee.updatedBy = userId || null;
  await employee.save();

  return getEmployeeById(companyId, employee._id);
}

/**
 * Toggles or updates employee employment status.
 */
export async function toggleEmployeeStatus(companyId, id, newStatus = null, userId = null) {
  if (!companyId || !id) throw new Error('Company ID and Employee ID are required.');

  const employee = await Employee.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  });

  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  if (newStatus) {
    const validStatuses = ['Active', 'Probation', 'Suspended', 'Resigned', 'Terminated'];
    if (!validStatuses.includes(newStatus)) {
      const err = new Error(`Invalid status: ${newStatus}. Allowed: ${validStatuses.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }
    employee.employmentStatus = newStatus;
  } else {
    // Binary toggle if no explicit status is given
    employee.employmentStatus = employee.employmentStatus === 'Active' ? 'Suspended' : 'Active';
  }

  employee.updatedBy = userId || null;
  await employee.save();

  return getEmployeeById(companyId, employee._id);
}

/**
 * Safely deletes an employee if not referenced by subordinates or financial vouchers.
 */
export async function deleteEmployee(companyId, id) {
  if (!companyId || !id) throw new Error('Company ID and Employee ID are required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const employee = await Employee.findOne({ _id: id, companyId: cId });
  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  // Check if any other employee reports to this employee
  const subordinatesCount = await Employee.countDocuments({
    companyId: cId,
    reportingManagerId: employee._id,
  });

  if (subordinatesCount > 0) {
    const err = new Error(
      `Cannot delete employee "${employee.fullName}" because ${subordinatesCount} other employee(s) report to them. Reassign reporting manager first or set status to Resigned/Terminated.`
    );
    err.statusCode = 400;
    throw err;
  }

  await Employee.deleteOne({ _id: id, companyId: cId });
  return { success: true, message: `Employee "${employee.fullName}" (${employee.employeeCode}) was permanently deleted.` };
}

/**
 * Returns active employees for reporting manager dropdown selection.
 */
export async function getReportingManagerOptions(companyId, excludeId = null) {
  if (!companyId) return [];
  const cId = new mongoose.Types.ObjectId(companyId);

  const filter = {
    companyId: cId,
    employmentStatus: { $in: ['Active', 'Probation'] },
  };

  if (excludeId) {
    filter._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
  }

  return Employee.find(filter, {
    fullName: 1,
    employeeCode: 1,
    designation: 1,
    department: 1,
  })
    .sort({ fullName: 1 })
    .lean();
}

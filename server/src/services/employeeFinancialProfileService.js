import mongoose from 'mongoose';
import EmployeeFinancialProfile from '../models/EmployeeFinancialProfile.js';
import Employee from '../models/Employee.js';
import MasterSequence from '../models/MasterSequence.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import CostCentre from '../models/CostCentre.js';
import User from '../models/User.js';

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/**
 * Atomically allocates next profile code (e.g. EFP-0001, EFP-0002)
 */
export async function allocateNextProfileCode(companyId) {
  if (!companyId) throw new Error('Company ID is required to allocate profile code.');

  const prefix = 'EFP';
  const cId = new mongoose.Types.ObjectId(companyId);

  let seqDoc = await MasterSequence.findOneAndUpdate(
    { companyId: cId, entityType: 'EmployeeFinancialProfile' },
    { $inc: { currentSequence: 1 }, $setOnInsert: { prefix } },
    { new: true, upsert: true }
  );

  let candidateNum = seqDoc.currentSequence;
  let candidateCode = `${prefix}-${String(candidateNum).padStart(4, '0')}`;

  const exists = await EmployeeFinancialProfile.findOne({
    companyId: cId,
    profileCode: candidateCode,
  });

  if (exists) {
    const allDocs = await EmployeeFinancialProfile.find(
      { companyId: cId },
      { profileCode: 1 }
    ).lean();
    let maxNum = candidateNum;
    for (const doc of allDocs) {
      if (doc.profileCode && doc.profileCode.startsWith(`${prefix}-`)) {
        const numPart = parseInt(doc.profileCode.split('-')[1], 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }

    const nextSeq = maxNum + 1;
    seqDoc = await MasterSequence.findOneAndUpdate(
      { companyId: cId, entityType: 'EmployeeFinancialProfile' },
      { $set: { currentSequence: nextSeq } },
      { new: true, upsert: true }
    );
    candidateCode = `${prefix}-${String(nextSeq).padStart(4, '0')}`;
  }

  return candidateCode;
}

/**
 * Creates an Employee Financial Profile
 */
export async function createFinancialProfile(companyId, data, userId = null) {
  if (!companyId) throw new Error('Company ID is required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  // 1. Validate Employee
  if (!data.employeeId) {
    const err = new Error('Employee selection is required.');
    err.statusCode = 400;
    throw err;
  }

  const employee = await Employee.findOne({
    _id: data.employeeId,
    companyId: cId,
  });

  if (!employee) {
    const err = new Error('Selected employee does not exist in this company.');
    err.statusCode = 404;
    throw err;
  }

  // 2. Prevent duplicate active financial profiles for same employee
  const existingActive = await EmployeeFinancialProfile.findOne({
    companyId: cId,
    employeeId: employee._id,
    status: 'Active',
  });

  if (existingActive) {
    const err = new Error(
      `An active financial profile (${existingActive.profileCode}) already exists for ${employee.fullName}. Deactivate or edit the existing profile first.`
    );
    err.statusCode = 400;
    throw err;
  }

  // 3. Validate IFSC if provided
  if (data.ifscCode && data.ifscCode.trim()) {
    const cleanIfsc = data.ifscCode.trim().toUpperCase();
    if (!IFSC_REGEX.test(cleanIfsc)) {
      const err = new Error('Invalid IFSC code format (e.g. HDFC0001234).');
      err.statusCode = 400;
      throw err;
    }
  }

  // 4. Calculate Salary Fields defensively
  const basicSalary = Math.max(0, Number(data.basicSalary) || 0);
  const hra = Math.max(0, Number(data.hra) || 0);
  const da = Math.max(0, Number(data.da) || 0);
  const otherAllowances = Math.max(0, Number(data.otherAllowances) || 0);
  const grossSalary = basicSalary + hra + da + otherAllowances;

  const pfDeduction = Math.max(0, Number(data.pfDeduction) || 0);
  const professionalTax = Math.max(0, Number(data.professionalTax) || 0);
  const tdsDeduction = Math.max(0, Number(data.tdsDeduction) || 0);
  const otherDeductions = Math.max(0, Number(data.otherDeductions) || 0);
  const totalDeductions = pfDeduction + professionalTax + tdsDeduction + otherDeductions;

  const netSalary = Math.max(0, grossSalary - totalDeductions);
  const ctc = Math.max(0, Number(data.ctc) || (data.salaryType === 'Annual' ? grossSalary : grossSalary * 12));

  // 5. Allocate Sequential Code
  const profileCode = await allocateNextProfileCode(companyId);

  const profile = new EmployeeFinancialProfile({
    companyId: cId,
    employeeId: employee._id,
    profileCode,
    salaryType: data.salaryType || 'Monthly',
    ctc,
    basicSalary,
    hra,
    da,
    otherAllowances,
    grossSalary,
    pfDeduction,
    professionalTax,
    tdsDeduction,
    otherDeductions,
    totalDeductions,
    netSalary,
    effectiveFrom: data.effectiveFrom ? new Date(data.effectiveFrom) : new Date(),
    effectiveTo: data.effectiveTo ? new Date(data.effectiveTo) : null,
    bankName: data.bankName ? data.bankName.trim() : '',
    accountHolderName: data.accountHolderName ? data.accountHolderName.trim() : employee.fullName,
    accountNumber: data.accountNumber ? data.accountNumber.trim() : '',
    ifscCode: data.ifscCode ? data.ifscCode.trim().toUpperCase() : '',
    bankBranch: data.bankBranch ? data.bankBranch.trim() : '',
    paymentMode: data.paymentMode || 'Bank Transfer',
    salaryPayableLedgerId: data.salaryPayableLedgerId || employee.salaryPayableLedgerId || null,
    staffAdvanceLedgerId: data.staffAdvanceLedgerId || null,
    staffLoanLedgerId: data.staffLoanLedgerId || null,
    reimbursementPayableLedgerId: data.reimbursementPayableLedgerId || null,
    branchId: data.branchId || employee.branchId || null,
    costCentreId: data.costCentreId || employee.costCentreId || null,
    paymentTerms: data.paymentTerms || 'Monthly 1st',
    status: data.status || 'Active',
    remarks: data.remarks ? data.remarks.trim() : '',
    createdBy: userId || null,
    updatedBy: userId || null,
  });

  await profile.save();

  // Update employee's financialProfileStatus to Configured
  await Employee.findByIdAndUpdate(employee._id, {
    financialProfileStatus: 'Configured',
    salaryPayableLedgerId: profile.salaryPayableLedgerId || employee.salaryPayableLedgerId,
  });

  return getFinancialProfileById(companyId, profile._id);
}

/**
 * Retrieves a single profile by ID with populated references
 */
export async function getFinancialProfileById(companyId, id) {
  if (!companyId || !id) return null;

  const profile = await EmployeeFinancialProfile.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  })
    .populate('employeeId', 'fullName employeeCode department designation mobile officialEmail pan joiningDate employmentStatus')
    .populate('branchId', 'name code city isPrimary')
    .populate('costCentreId', 'name code')
    .populate('salaryPayableLedgerId', 'name code category')
    .populate('staffAdvanceLedgerId', 'name code category')
    .populate('staffLoanLedgerId', 'name code category')
    .populate('reimbursementPayableLedgerId', 'name code category')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!profile) {
    const err = new Error('Employee Financial Profile not found.');
    err.statusCode = 404;
    throw err;
  }

  return profile;
}

/**
 * Lists Financial Profiles with search, status, and branch filters
 */
export async function listFinancialProfiles(companyId, query = {}) {
  if (!companyId) throw new Error('Company ID is required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const filter = { companyId: cId };

  if (query.status && query.status !== 'All') {
    filter.status = query.status;
  }

  if (query.branchId && query.branchId !== 'All') {
    filter.branchId = new mongoose.Types.ObjectId(query.branchId);
  }

  if (query.employeeId) {
    filter.employeeId = new mongoose.Types.ObjectId(query.employeeId);
  }

  // Search by profileCode, bankName, or employee fullName/code
  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    const regex = new RegExp(term, 'i');

    const matchingEmployees = await Employee.find(
      {
        companyId: cId,
        $or: [{ fullName: regex }, { employeeCode: regex }],
      },
      { _id: 1 }
    ).lean();

    const empIds = matchingEmployees.map((e) => e._id);

    filter.$or = [
      { profileCode: regex },
      { bankName: regex },
      { accountHolderName: regex },
      { employeeId: { $in: empIds } },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = query.sortField || 'createdAt';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder };

  const [profiles, total, statsAgg] = await Promise.all([
    EmployeeFinancialProfile.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('employeeId', 'fullName employeeCode department designation mobile officialEmail')
      .populate('branchId', 'name code city')
      .populate('salaryPayableLedgerId', 'name code')
      .lean({ virtuals: true }),
    EmployeeFinancialProfile.countDocuments(filter),
    EmployeeFinancialProfile.aggregate([
      { $match: { companyId: cId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } },
          inactive: { $sum: { $cond: [{ $eq: ['$status', 'Inactive'] }, 1, 0] } },
          totalMonthlySalary: {
            $sum: { $cond: [{ $eq: ['$status', 'Active'] }, '$netSalary', 0] },
          },
        },
      },
    ]),
  ]);

  const stats = statsAgg[0] || {
    total: 0,
    active: 0,
    inactive: 0,
    totalMonthlySalary: 0,
  };

  return {
    profiles,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    stats,
  };
}

/**
 * Updates an Employee Financial Profile
 */
export async function updateFinancialProfile(companyId, id, updateData, userId = null) {
  if (!companyId || !id) throw new Error('Company ID and Profile ID are required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const profile = await EmployeeFinancialProfile.findOne({
    _id: id,
    companyId: cId,
  });

  if (!profile) {
    const err = new Error('Employee Financial Profile not found.');
    err.statusCode = 404;
    throw err;
  }

  // IMMUTABILITY CHECK: profileCode cannot be altered
  if (
    updateData.profileCode &&
    updateData.profileCode.trim().toUpperCase() !== profile.profileCode
  ) {
    const err = new Error(
      `Profile Code is permanently locked and cannot be modified. (Existing: "${profile.profileCode}", Attempted: "${updateData.profileCode}")`
    );
    err.statusCode = 400;
    throw err;
  }

  // If changing employee, ensure no other active profile exists
  if (updateData.employeeId && String(updateData.employeeId) !== String(profile.employeeId)) {
    const existingActive = await EmployeeFinancialProfile.findOne({
      companyId: cId,
      employeeId: updateData.employeeId,
      status: 'Active',
      _id: { $ne: profile._id },
    });
    if (existingActive) {
      const err = new Error('Another active financial profile already exists for that employee.');
      err.statusCode = 400;
      throw err;
    }
    profile.employeeId = updateData.employeeId;
  }

  // Validate IFSC
  if (updateData.ifscCode !== undefined) {
    if (updateData.ifscCode && updateData.ifscCode.trim()) {
      const cleanIfsc = updateData.ifscCode.trim().toUpperCase();
      if (!IFSC_REGEX.test(cleanIfsc)) {
        const err = new Error('Invalid IFSC code format.');
        err.statusCode = 400;
        throw err;
      }
      profile.ifscCode = cleanIfsc;
    } else {
      profile.ifscCode = '';
    }
  }

  // Recalculate salary
  if (updateData.salaryType !== undefined) profile.salaryType = updateData.salaryType;
  if (updateData.basicSalary !== undefined) profile.basicSalary = Math.max(0, Number(updateData.basicSalary) || 0);
  if (updateData.hra !== undefined) profile.hra = Math.max(0, Number(updateData.hra) || 0);
  if (updateData.da !== undefined) profile.da = Math.max(0, Number(updateData.da) || 0);
  if (updateData.otherAllowances !== undefined) profile.otherAllowances = Math.max(0, Number(updateData.otherAllowances) || 0);

  profile.grossSalary = profile.basicSalary + profile.hra + profile.da + profile.otherAllowances;

  if (updateData.pfDeduction !== undefined) profile.pfDeduction = Math.max(0, Number(updateData.pfDeduction) || 0);
  if (updateData.professionalTax !== undefined) profile.professionalTax = Math.max(0, Number(updateData.professionalTax) || 0);
  if (updateData.tdsDeduction !== undefined) profile.tdsDeduction = Math.max(0, Number(updateData.tdsDeduction) || 0);
  if (updateData.otherDeductions !== undefined) profile.otherDeductions = Math.max(0, Number(updateData.otherDeductions) || 0);

  profile.totalDeductions = profile.pfDeduction + profile.professionalTax + profile.tdsDeduction + profile.otherDeductions;
  profile.netSalary = Math.max(0, profile.grossSalary - profile.totalDeductions);

  if (updateData.ctc !== undefined) {
    profile.ctc = Math.max(0, Number(updateData.ctc) || (profile.salaryType === 'Annual' ? profile.grossSalary : profile.grossSalary * 12));
  }

  // Bank & payments
  if (updateData.bankName !== undefined) profile.bankName = updateData.bankName ? updateData.bankName.trim() : '';
  if (updateData.accountHolderName !== undefined) profile.accountHolderName = updateData.accountHolderName ? updateData.accountHolderName.trim() : '';
  if (updateData.accountNumber !== undefined) profile.accountNumber = updateData.accountNumber ? updateData.accountNumber.trim() : '';
  if (updateData.bankBranch !== undefined) profile.bankBranch = updateData.bankBranch ? updateData.bankBranch.trim() : '';
  if (updateData.paymentMode !== undefined) profile.paymentMode = updateData.paymentMode || 'Bank Transfer';

  // Dates & ledgers
  if (updateData.effectiveFrom !== undefined) profile.effectiveFrom = updateData.effectiveFrom ? new Date(updateData.effectiveFrom) : profile.effectiveFrom;
  if (updateData.effectiveTo !== undefined) profile.effectiveTo = updateData.effectiveTo ? new Date(updateData.effectiveTo) : null;
  if (updateData.salaryPayableLedgerId !== undefined) profile.salaryPayableLedgerId = updateData.salaryPayableLedgerId || null;
  if (updateData.staffAdvanceLedgerId !== undefined) profile.staffAdvanceLedgerId = updateData.staffAdvanceLedgerId || null;
  if (updateData.staffLoanLedgerId !== undefined) profile.staffLoanLedgerId = updateData.staffLoanLedgerId || null;
  if (updateData.reimbursementPayableLedgerId !== undefined) profile.reimbursementPayableLedgerId = updateData.reimbursementPayableLedgerId || null;
  if (updateData.branchId !== undefined) profile.branchId = updateData.branchId || null;
  if (updateData.costCentreId !== undefined) profile.costCentreId = updateData.costCentreId || null;
  if (updateData.paymentTerms !== undefined) profile.paymentTerms = updateData.paymentTerms ? updateData.paymentTerms.trim() : 'Monthly 1st';
  if (updateData.status !== undefined) profile.status = updateData.status;
  if (updateData.remarks !== undefined) profile.remarks = updateData.remarks ? updateData.remarks.trim() : '';

  profile.updatedBy = userId || null;
  await profile.save();

  return getFinancialProfileById(companyId, profile._id);
}

/**
 * Toggles status (Active / Inactive)
 */
export async function toggleProfileStatus(companyId, id, newStatus = null, userId = null) {
  if (!companyId || !id) throw new Error('Company ID and Profile ID are required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const profile = await EmployeeFinancialProfile.findOne({
    _id: id,
    companyId: cId,
  });

  if (!profile) {
    const err = new Error('Employee Financial Profile not found.');
    err.statusCode = 404;
    throw err;
  }

  const targetStatus = newStatus || (profile.status === 'Active' ? 'Inactive' : 'Active');

  if (targetStatus === 'Active') {
    // Check if another profile is already active for this employee
    const activeExists = await EmployeeFinancialProfile.findOne({
      companyId: cId,
      employeeId: profile.employeeId,
      status: 'Active',
      _id: { $ne: profile._id },
    });
    if (activeExists) {
      const err = new Error(
        `Another profile (${activeExists.profileCode}) is already Active for this employee. Deactivate it first.`
      );
      err.statusCode = 400;
      throw err;
    }
  }

  profile.status = targetStatus;
  profile.updatedBy = userId || null;
  await profile.save();

  // Update employee status reference
  const anyActive = await EmployeeFinancialProfile.findOne({
    companyId: cId,
    employeeId: profile.employeeId,
    status: 'Active',
  });

  await Employee.findByIdAndUpdate(profile.employeeId, {
    financialProfileStatus: anyActive ? 'Configured' : 'Pending',
  });

  return getFinancialProfileById(companyId, profile._id);
}

/**
 * Deletes a financial profile
 */
export async function deleteFinancialProfile(companyId, id) {
  if (!companyId || !id) throw new Error('Company ID and Profile ID are required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const profile = await EmployeeFinancialProfile.findOne({ _id: id, companyId: cId });
  if (!profile) {
    const err = new Error('Employee Financial Profile not found.');
    err.statusCode = 404;
    throw err;
  }

  const empId = profile.employeeId;
  await EmployeeFinancialProfile.deleteOne({ _id: id, companyId: cId });

  // Update employee financial profile status if none remaining
  const remainingActive = await EmployeeFinancialProfile.findOne({
    companyId: cId,
    employeeId: empId,
    status: 'Active',
  });

  await Employee.findByIdAndUpdate(empId, {
    financialProfileStatus: remainingActive ? 'Configured' : 'Pending',
  });

  return { success: true, message: `Financial profile "${profile.profileCode}" deleted successfully.` };
}

import mongoose from 'mongoose';
import Contractor from '../models/Contractor.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import MasterSequence from '../models/MasterSequence.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import User from '../models/User.js';
import { escapeRegex } from '../utils/regex.js';
import { pickAllowedFields, sanitizeScalarFilter, safeSortField } from '../utils/dto.js';

const CONTRACTOR_WRITABLE_FIELDS = [
  'branchId',
  'contractorName',
  'legalName',
  'contractorType',
  'contactPerson',
  'mobile',
  'alternateMobile',
  'email',
  'website',
  'addressLine1',
  'addressLine2',
  'city',
  'district',
  'state',
  'stateCode',
  'pinCode',
  'country',
  'bankName',
  'accountHolderName',
  'accountNumber',
  'ifscCode',
  'branchName',
  'gstRegistrationType',
  'gstin',
  'pan',
  'tdsApplicable',
  'tdsSection',
  'tdsConfigurationId',
  'contractorClassification',
  'tdsRate',
  'lowerDeductionCertificate',
  'labourLicenseNo',
  'pfEsicRegistration',
  'linkedLedgerId',
  'openingBalance',
  'openingBalanceType',
  'creditLimit',
  'creditPeriod',
  'paymentTerms',
  'status',
  'remarks',
];

const CONTRACTOR_SORT_FIELDS = ['createdAt', 'updatedAt', 'contractorName', 'contractorCode', 'status', 'openingBalance'];

// Regex constants for statutory and format validation
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Mask sensitive bank account number (preserving only the last 4 digits)
 */
export function maskAccountNumber(acc) {
  if (!acc || typeof acc !== 'string') return '';
  const clean = acc.trim();
  if (clean.length <= 4) return '••••';
  const last4 = clean.slice(-4);
  return '•'.repeat(Math.max(4, clean.length - 4)) + last4;
}

/**
 * Scan existing contractors in the company to find the highest sequential number.
 */
async function getHighestExistingContractorNumber(companyId) {
  const prefix = 'CON';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

  const contractors = await Contractor.find(
    { companyId, contractorCode: { $regex: regex } },
    { contractorCode: 1 }
  ).lean();

  let maxNum = 0;
  for (const c of contractors) {
    const match = c.contractorCode?.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum;
}

/**
 * Preview the next available sequential Contractor Code without incrementing sequence.
 * Format: CON-0001, CON-0002, etc.
 */
export async function getNextContractorCode(companyId) {
  const prefix = 'CON';
  const [seqDoc, maxExisting] = await Promise.all([
    MasterSequence.findOne({ companyId, entityType: 'Contractor' }).lean(),
    getHighestExistingContractorNumber(companyId),
  ]);

  const currentMax = Math.max(seqDoc?.currentSequence || 0, maxExisting);
  const nextNum = currentMax + 1;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

/**
 * Atomically allocate and lock the next sequential Contractor Code for creation.
 * Guaranteed uniqueness, concurrency safe, and guarantees deleted/inactive
 * codes are NEVER reused.
 */
export async function allocateNextContractorCode(companyId) {
  const prefix = 'CON';
  const maxExisting = await getHighestExistingContractorNumber(companyId);

  // 1. Ensure sequence record exists initialized to at least maxExisting
  await MasterSequence.updateOne(
    { companyId, entityType: 'Contractor' },
    {
      $setOnInsert: {
        prefix,
        currentSequence: maxExisting,
      },
    },
    { upsert: true }
  );

  // 2. Atomically increment the sequence counter
  const updatedSeq = await MasterSequence.findOneAndUpdate(
    { companyId, entityType: 'Contractor' },
    {
      $set: { prefix },
      $inc: { currentSequence: 1 },
    },
    { new: true, upsert: true }
  );

  // 3. If counter was behind highest existing record in DB, advance it safely
  let finalNum = updatedSeq.currentSequence;
  if (finalNum <= maxExisting) {
    finalNum = maxExisting + 1;
    await MasterSequence.updateOne(
      { companyId, entityType: 'Contractor' },
      { $set: { currentSequence: finalNum } }
    );
  }

  return `${prefix}-${String(finalNum).padStart(4, '0')}`;
}

/**
 * Validate contractor input data strictly against ERP accounting rules.
 */
export async function validateContractorData(companyId, data, currentContractorId = null) {
  // 1. Mandatory Contractor Name
  if (data.contractorName !== undefined || !currentContractorId) {
    if (!data.contractorName || !data.contractorName.trim()) {
      const err = new Error('Contractor name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 2. Contractor Code Immutability & Uniqueness
  if (data.contractorCode && data.contractorCode.trim()) {
    const formattedCode = data.contractorCode.trim().toUpperCase();
    if (currentContractorId) {
      // In update mode: contractorCode must match the existing record; cannot be altered
      const existing = await Contractor.findById(currentContractorId).lean();
      if (existing && formattedCode !== existing.contractorCode) {
        const err = new Error(
          `Contractor Code is permanently locked and cannot be modified. (Existing: "${existing.contractorCode}", Attempted: "${formattedCode}")`
        );
        err.statusCode = 400;
        err.code = 'CONTRACTOR_CODE_IMMUTABLE';
        throw err;
      }
    } else {
      const existingCode = await Contractor.findOne({
        companyId,
        contractorCode: formattedCode,
      });
      if (existingCode) {
        const err = new Error(`Contractor code "${formattedCode}" is already assigned to another contractor.`);
        err.statusCode = 409;
        err.code = 'DUPLICATE_CONTRACTOR_CODE';
        throw err;
      }
    }
  }

  // 3. Email format validation
  if (data.email && data.email.trim()) {
    if (!EMAIL_REGEX.test(data.email.trim())) {
      const err = new Error('Invalid email address format.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 4. Mobile number validation
  if (data.mobile && data.mobile.trim()) {
    if (!PHONE_REGEX.test(data.mobile.trim())) {
      const err = new Error('Invalid mobile number format. Please provide a valid 7 to 15 digit telephone or mobile number.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 5. PAN format validation
  const pan = data.pan ? data.pan.trim().toUpperCase() : '';
  if (pan) {
    if (!PAN_REGEX.test(pan)) {
      const err = new Error(`Invalid PAN format "${pan}". Expected 10 alphanumeric characters (e.g. ABCDE1234F).`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 6. GST Registration Type and GSTIN Validation
  const regType = data.gstRegistrationType || 'Unregistered';
  const gstin = data.gstin ? data.gstin.trim().toUpperCase() : '';

  if (['Regular', 'Composition'].includes(regType)) {
    if (!gstin) {
      const err = new Error(`GSTIN is mandatory for "${regType}" registered contractors.`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  if (gstin) {
    if (!GSTIN_REGEX.test(gstin)) {
      const err = new Error(`Invalid GSTIN format "${gstin}". Must be a valid 15-character Indian Goods and Services Tax Identification Number.`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Check if PAN embedded in GSTIN matches PAN field
    const panFromGstin = gstin.substring(2, 12);
    if (pan && pan !== panFromGstin) {
      const err = new Error(`PAN mismatch: PAN field (${pan}) does not match PAN embedded in GSTIN (${panFromGstin}).`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Check stateCode matching first 2 digits of GSTIN if stateCode provided
    if (data.stateCode && data.stateCode.trim()) {
      const statePrefix = data.stateCode.trim().padStart(2, '0');
      if (gstin.substring(0, 2) !== statePrefix) {
        const err = new Error(`State code mismatch: State code (${statePrefix}) does not match GSTIN state prefix (${gstin.substring(0, 2)}).`);
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
    }

    // Prevent duplicate GSTIN within the same company
    const gstinQuery = { companyId, gstin };
    if (currentContractorId) {
      gstinQuery._id = { $ne: currentContractorId };
    }
    const duplicateGstin = await Contractor.findOne(gstinQuery);
    if (duplicateGstin) {
      const err = new Error(`Another contractor ("${duplicateGstin.contractorName}" - ${duplicateGstin.contractorCode}) already exists with GSTIN "${gstin}".`);
      err.statusCode = 409;
      err.code = 'DUPLICATE_GSTIN';
      throw err;
    }
  }

  // 7. Linked Ledger Validation
  if (data.linkedLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.linkedLedgerId)) {
      const err = new Error('Invalid format for linked ledger ID.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }

    const linkedLedger = await Ledger.findOne({
      _id: data.linkedLedgerId,
      company: companyId,
    });

    if (!linkedLedger) {
      const err = new Error('The selected linked ledger does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'LINKED_LEDGER_NOT_FOUND';
      throw err;
    }
  }

  // 8. Branch Validation
  if (data.branchId) {
    if (!mongoose.Types.ObjectId.isValid(data.branchId)) {
      const err = new Error('Invalid format for branch ID.');
      err.statusCode = 400;
      err.code = 'INVALID_BRANCH_ID';
      throw err;
    }

    const branch = await Branch.findOne({
      _id: data.branchId,
      company: companyId,
    });

    if (!branch) {
      const err = new Error('The selected branch does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'BRANCH_NOT_FOUND';
      throw err;
    }
  }

  // 9. TDS validation
  if (data.tdsApplicable) {
    if (data.tdsRate !== undefined) {
      const rate = Number(data.tdsRate);
      if (isNaN(rate) || rate < 0 || rate > 100) {
        const err = new Error('TDS rate must be between 0% and 100%.');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
    }
  }

  // 10. Financial limits
  if (data.openingBalance !== undefined) {
    const ob = Number(data.openingBalance);
    if (isNaN(ob) || ob < 0) {
      const err = new Error('Opening balance must be a non-negative number.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  if (data.creditLimit !== undefined) {
    const cl = Number(data.creditLimit);
    if (isNaN(cl) || cl < 0) {
      const err = new Error('Credit limit must be a non-negative number.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  if (data.creditPeriod !== undefined) {
    const cp = Number(data.creditPeriod);
    if (isNaN(cp) || cp < 0) {
      const err = new Error('Credit period (days) must be a non-negative integer.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }
}

/**
 * Create a new Contractor with concurrency-safe atomic code generation.
 */
export async function createContractor(companyId, data, userId = null) {
  await validateContractorData(companyId, data);

  // Contractor Code is always auto-assigned from the atomic sequence counter and permanently locked
  const assignedCode = await allocateNextContractorCode(companyId);

  const safeInput = pickAllowedFields(data, CONTRACTOR_WRITABLE_FIELDS);

  const payload = {
    ...safeInput,
    companyId,
    contractorCode: assignedCode,
    contractorName: data.contractorName.trim(),
    legalName: data.legalName ? data.legalName.trim() : '',
    gstin: data.gstin ? data.gstin.trim().toUpperCase() : '',
    pan: data.pan ? data.pan.trim().toUpperCase() : (data.gstin ? data.gstin.trim().toUpperCase().substring(2, 12) : ''),
    stateCode: data.stateCode ? data.stateCode.trim() : (data.gstin ? data.gstin.trim().substring(0, 2) : ''),
    addressLine1: data.addressLine1 || data.address || '',
    branchName: data.branchName || data.bankBranch || '',
    openingBalanceType: data.openingBalanceType || 'Cr', // Default Creditor
    status: data.status || 'Active',
    createdBy: userId,
    updatedBy: userId,
  };

  const maxAttempts = 3;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const contractor = new Contractor(payload);
      const saved = await contractor.save();
      return await getContractorById(companyId, saved._id, { unmaskBank: true });
    } catch (saveErr) {
      // Handle race condition on contractorCode
      if (saveErr.code === 11000 && saveErr.keyPattern?.contractorCode) {
        payload.contractorCode = await allocateNextContractorCode(companyId);
        continue;
      }
      throw saveErr;
    }
  }

  throw new Error('Failed to assign a unique contractor code after multiple attempts. Please try again.');
}

/**
 * List contractors with search, filtering, pagination, KPI stats, and sensitive data protection.
 */
export async function listContractors(companyId, query = {}) {
  const filter = { companyId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'all' && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const contractorTypeFilter = sanitizeScalarFilter(query.contractorType);
  if (contractorTypeFilter && contractorTypeFilter !== 'all' && contractorTypeFilter !== 'All') {
    filter.contractorType = contractorTypeFilter;
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'all' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = branchFilter;
  }

  if (query.tdsApplicable !== undefined && query.tdsApplicable !== 'all' && query.tdsApplicable !== 'All') {
    filter.tdsApplicable = query.tdsApplicable === 'true' || query.tdsApplicable === true;
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    filter.$or = [
      { contractorName: { $regex: safeSearch, $options: 'i' } },
      { legalName: { $regex: safeSearch, $options: 'i' } },
      { contractorCode: { $regex: safeSearch, $options: 'i' } },
      { contactPerson: { $regex: safeSearch, $options: 'i' } },
      { mobile: { $regex: safeSearch, $options: 'i' } },
      { email: { $regex: safeSearch, $options: 'i' } },
      { pan: { $regex: safeSearch, $options: 'i' } },
      { gstin: { $regex: safeSearch, $options: 'i' } },
      { city: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = safeSortField(query.sortField, CONTRACTOR_SORT_FIELDS, 'createdAt');
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder, _id: sortOrder };

  const [contractors, totalCount, statsAgg] = await Promise.all([
    Contractor.find(filter)
      .populate('linkedLedgerId', 'name code accountType group')
      .populate('branchId', 'name code city state')
      .populate('tdsConfigurationId', 'ruleName tdsNature tdsPercentage')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Contractor.countDocuments(filter),
    Contractor.aggregate([
      { $match: { companyId: new mongoose.Types.ObjectId(companyId) } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } },
          inactive: { $sum: { $cond: [{ $eq: ['$status', 'Inactive'] }, 1, 0] } },
          totalOpeningBalance: { $sum: '$openingBalance' },
        },
      },
    ]),
  ]);

  const stats = statsAgg[0] || {
    total: 0,
    active: 0,
    inactive: 0,
    totalOpeningBalance: 0,
  };

  // Mask sensitive bank details in list view
  const maskedContractors = contractors.map((c) => {
    return {
      ...c,
      accountNumber: maskAccountNumber(c.accountNumber),
    };
  });

  return {
    contractors: maskedContractors,
    pagination: {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    },
    stats,
  };
}

/**
 * Get single contractor by ID with complete details.
 */
export async function getContractorById(companyId, id, options = {}) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid contractor ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const contractor = await Contractor.findOne({ _id: id, companyId })
    .populate('linkedLedgerId', 'name code accountType group openingBalance openingBalanceType')
    .populate('branchId', 'name code city state')
    .populate('tdsConfigurationId', 'ruleName tdsNature tdsPercentage thresholdAmount')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!contractor) {
    const err = new Error('Contractor not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return contractor;
}

/**
 * Update an existing Contractor.
 * Permanently locks contractorCode, companyId, and createdAt.
 */
export async function updateContractor(companyId, id, data, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid contractor ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const existing = await Contractor.findOne({ _id: id, companyId });
  if (!existing) {
    const err = new Error('Contractor not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  await validateContractorData(companyId, data, id);

  const updateFields = pickAllowedFields(data, CONTRACTOR_WRITABLE_FIELDS);

  if (updateFields.contractorName) {
    updateFields.contractorName = updateFields.contractorName.trim();
  }
  if (updateFields.legalName !== undefined) {
    updateFields.legalName = updateFields.legalName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin.trim().toUpperCase();
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan.trim().toUpperCase();
  }
  if (typeof data.address === 'string' && data.address && !updateFields.addressLine1) {
    updateFields.addressLine1 = data.address;
  }
  if (typeof data.bankBranch === 'string' && data.bankBranch && !updateFields.branchName) {
    updateFields.branchName = data.bankBranch;
  }

  updateFields.updatedBy = userId;

  const updated = await Contractor.findOneAndUpdate(
    { _id: id, companyId },
    { $set: updateFields },
    { new: true, runValidators: true }
  )
    .populate('linkedLedgerId', 'name code accountType group')
    .populate('branchId', 'name code city state')
    .populate('tdsConfigurationId', 'ruleName tdsNature tdsPercentage')
    .lean();

  return updated;
}

/**
 * Toggle contractor status between Active and Inactive.
 */
export async function toggleContractorStatus(companyId, id, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid contractor ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const contractor = await Contractor.findOne({ _id: id, companyId });
  if (!contractor) {
    const err = new Error('Contractor not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  contractor.status = contractor.status === 'Active' ? 'Inactive' : 'Active';
  contractor.updatedBy = userId;
  await contractor.save();

  return contractor;
}

/**
 * Delete a contractor record safely.
 */
export async function deleteContractor(companyId, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid contractor ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const contractor = await Contractor.findOne({ _id: id, companyId });
  if (!contractor) {
    const err = new Error('Contractor not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  await Contractor.deleteOne({ _id: id, companyId });
  return { message: `Contractor "${contractor.contractorName}" (${contractor.contractorCode}) removed successfully.` };
}

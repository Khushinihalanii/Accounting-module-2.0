import mongoose from 'mongoose';
import Vendor from '../models/Vendor.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import MasterSequence from '../models/MasterSequence.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
} from './codeGeneratorService.js';
import { resolveOpeningChange } from './partySyncService.js';
import { withLedgerMasterLock } from './ledgerService.js';
import {
  assertMayEnterOpening,
  deletePartyKeepLedger,
  readRequestedLedgerId,
  savePartyWithLedger,
} from './partyLedgerService.js';
import { escapeRegex } from '../utils/regex.js';
import { pickAllowedFields, sanitizeScalarFilter, safeSortField } from '../utils/dto.js';

const VENDOR_WRITABLE_FIELDS = [
  'branchId',
  'vendorName',
  'legalName',
  'vendorType',
  'partyRole',
  'contactPerson',
  'mobile',
  'alternateMobile',
  'email',
  'website',
  'address',
  'addressLine2',
  'city',
  'state',
  'stateCode',
  'pinCode',
  'country',
  'gstRegistrationType',
  'gstin',
  'pan',
  'tdsApplicable',
  'tdsSection',
  'tdsRate',
  'msmeType',
  'msmeUdyamNumber',
  'linkedLedgerId',
  'openingBalance',
  'openingBalanceType',
  'creditLimit',
  'creditPeriod',
  'paymentTerms',
  'bankName',
  'accountHolderName',
  'accountNumber',
  'ifscCode',
  'bankBranch',
  'status',
  'remarks',
];

const VENDOR_SORT_FIELDS = ['createdAt', 'updatedAt', 'vendorName', 'vendorCode', 'status', 'openingBalance'];

// Regex constants for statutory and format validation
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Preview the next available sequential Party / Vendor Code without incrementing the persistent sequence.
 * Format: {UNITPREFIX}-PTY-001 (unit-wise when branchId is selected) or PTY-001 (organization-level).
 */
export async function getNextVendorCode(companyId, branchId = null) {
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Party,
    model: Vendor,
  });
  return result.code;
}

/**
 * Atomically allocate and lock the next sequential Party / Vendor Code for creation.
 * Guaranteed uniqueness, safe against concurrency, and guarantees deleted/inactive
 * party codes are NEVER reused.
 */
export async function allocateNextVendorCode(companyId, branchId = null) {
  const result = await allocateNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Party,
    model: Vendor,
  });
  return result.code;
}

/**
 * Validate vendor input data strictly against ERP accounting rules.
 */
export async function validateVendorData(companyId, data, currentVendorId = null) {
  // 1. Mandatory Vendor Name (mandatory on creation, or if explicitly provided in update)
  if (data.vendorName !== undefined || !currentVendorId) {
    if (!data.vendorName || !data.vendorName.trim()) {
      const err = new Error('Vendor name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 2. Vendor / Party Code Immutability validation (on create, code is auto-assigned atomically)
  if (currentVendorId && data.vendorCode && data.vendorCode.trim()) {
    const formattedCode = data.vendorCode.trim().toUpperCase();
    const existingVendor = await Vendor.findById(currentVendorId).lean();
    if (existingVendor && formattedCode !== existingVendor.vendorCode) {
      const err = new Error(
        `Vendor Code is permanently locked and cannot be modified. (Existing: "${existingVendor.vendorCode}", Attempted: "${formattedCode}")`
      );
      err.statusCode = 400;
      err.code = 'VENDOR_CODE_IMMUTABLE';
      throw err;
    }
  }

  // 2b. Party Role validation
  if (data.partyRole !== undefined && data.partyRole !== null && data.partyRole !== '') {
    if (!['Supplier', 'Customer', 'Both'].includes(data.partyRole)) {
      const err = new Error('Party role must be Supplier, Customer, or Both.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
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
      const err = new Error(`GSTIN is mandatory for "${regType}" registered vendors.`);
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

    // Check Duplicate GSTIN within the same company
    const gstinQuery = {
      companyId,
      gstin,
    };
    if (currentVendorId) {
      gstinQuery._id = { $ne: currentVendorId };
    }
    const duplicateGstin = await Vendor.findOne(gstinQuery);
    if (duplicateGstin) {
      const err = new Error(`Another vendor ("${duplicateGstin.vendorName}" - ${duplicateGstin.vendorCode}) already exists with GSTIN "${gstin}". Duplicate GSTINs are prevented.`);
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

  // 9. Financial limits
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
 * Create a new Vendor with concurrency-safe code generation, together with its ledger
 * under Sundry Creditors.
 */
export async function createVendor(companyId, data, userId = null, options = {}) {
  return withLedgerMasterLock(companyId, () => createVendorLocked(companyId, data, userId, options));
}

async function createVendorLocked(companyId, data, userId, { canEditOpeningBalance = true } = {}) {
  await validateVendorData(companyId, data);
  assertMayEnterOpening(data, canEditOpeningBalance);

  const branchId = data.branchId || data.branch || null;
  const partyRole = ['Supplier', 'Customer', 'Both'].includes(data.partyRole) ? data.partyRole : 'Supplier';

  // Party / Vendor Code is always auto-assigned from the atomic unit-aware sequence counter and permanently locked
  const assignedCode = await allocateNextVendorCode(companyId, branchId);

  const safeInput = pickAllowedFields(data, VENDOR_WRITABLE_FIELDS);

  const payload = {
    ...safeInput,
    companyId,
    linkedLedgerId: null, // set together with the ledger when the record is saved
    branchId: branchId || null,
    partyRole,
    vendorCode: assignedCode, // Strictly enforce auto-assigned sequence code
    vendorName: data.vendorName.trim(),
    legalName: data.legalName ? data.legalName.trim() : '',
    gstin: data.gstin ? data.gstin.trim().toUpperCase() : '',
    pan: data.pan ? data.pan.trim().toUpperCase() : (data.gstin ? data.gstin.trim().toUpperCase().substring(2, 12) : ''),
    stateCode: data.stateCode ? data.stateCode.trim() : (data.gstin ? data.gstin.trim().substring(0, 2) : ''),
    status: data.status || 'Active',
    createdBy: userId,
    updatedBy: userId,
  };

  const maxAttempts = 3;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const { saved } = await savePartyWithLedger(companyId, 'Vendor', {
        party: new Vendor(payload).toObject(),
        requestedLedgerId: readRequestedLedgerId(data.linkedLedgerId),
        syncOpening: Number(data.openingBalance) > 0,
        isNew: true,
        userId,
        save: ({ session, link }) => new Vendor({ ...payload, ...link }).save(session ? { session } : undefined),
      });
      return await getVendorById(companyId, saved._id);
    } catch (saveErr) {
      // Handle MongoDB E11000 duplicate key race on vendorCode
      if (saveErr.code === 11000 && saveErr.keyPattern?.vendorCode) {
        payload.vendorCode = await allocateNextVendorCode(companyId, branchId);
        continue;
      }
      throw saveErr;
    }
  }

  throw new Error('Failed to assign a unique vendor code after multiple attempts. Please try again.');
}

/**
 * List vendors with rich filtering, search, pagination, and KPI statistics.
 */
export async function listVendors(companyId, query = {}) {
  const filter = { companyId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'all' && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const vendorTypeFilter = sanitizeScalarFilter(query.vendorType);
  if (vendorTypeFilter && vendorTypeFilter !== 'all' && vendorTypeFilter !== 'All') {
    filter.vendorType = vendorTypeFilter;
  }

  const partyRoleFilter = sanitizeScalarFilter(query.partyRole);
  if (partyRoleFilter && partyRoleFilter !== 'all' && partyRoleFilter !== 'All') {
    if (partyRoleFilter === 'Supplier') {
      filter.partyRole = { $in: ['Supplier', 'Both'] };
    } else if (partyRoleFilter === 'Customer') {
      filter.partyRole = { $in: ['Customer', 'Both'] };
    } else {
      filter.partyRole = partyRoleFilter;
    }
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'all' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = branchFilter;
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    filter.$or = [
      { vendorName: { $regex: safeSearch, $options: 'i' } },
      { legalName: { $regex: safeSearch, $options: 'i' } },
      { vendorCode: { $regex: safeSearch, $options: 'i' } },
      { contactPerson: { $regex: safeSearch, $options: 'i' } },
      { gstin: { $regex: safeSearch, $options: 'i' } },
      { pan: { $regex: safeSearch, $options: 'i' } },
      { mobile: { $regex: safeSearch, $options: 'i' } },
      { email: { $regex: safeSearch, $options: 'i' } },
      { city: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = safeSortField(query.sortField, VENDOR_SORT_FIELDS, 'createdAt');
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder };

  const [vendors, totalCount, statsAgg] = await Promise.all([
    Vendor.find(filter)
      .populate('linkedLedgerId', 'name code accountType group')
      .populate('branchId', 'name code')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Vendor.countDocuments(filter),
    Vendor.aggregate([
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

  return {
    vendors,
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
 * Retrieve a vendor by ID with populated references.
 */
export async function getVendorById(companyId, vendorId) {
  if (!mongoose.Types.ObjectId.isValid(vendorId)) {
    const err = new Error('Invalid vendor ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const vendor = await Vendor.findOne({ _id: vendorId, companyId })
    .populate('linkedLedgerId', 'name code accountType group openingBalance openingBalanceType')
    .populate('branchId', 'name code city state')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!vendor) {
    const err = new Error(`Vendor with ID "${vendorId}" was not found.`);
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return vendor;
}

/** Stores the changed fields and brings the vendor's ledger in line in the same transaction. */
function saveVendorChanges(companyId, vendor, updateFields, options = {}) {
  return savePartyWithLedger(companyId, 'Vendor', {
    ...options,
    party: { ...vendor, ...updateFields },
    save: async ({ session, link }) => {
      const filter = { _id: vendor._id, companyId };
      await Vendor.updateOne(filter, { $set: { ...updateFields, ...link } }, { runValidators: true, ...(session ? { session } : {}) });
      return Vendor.findOne(filter, null, session ? { session } : undefined).lean();
    },
  });
}

/**
 * Update an existing vendor record.
 */
export async function updateVendor(companyId, vendorId, data, userId = null, options = {}) {
  return withLedgerMasterLock(companyId, () => updateVendorLocked(companyId, vendorId, data, userId, options));
}

async function updateVendorLocked(companyId, vendorId, data, userId, { canEditOpeningBalance = true } = {}) {
  const existingVendor = await getVendorById(companyId, vendorId);

  // Strict immutability protection: reject any attempt to modify vendorCode
  if (data.vendorCode !== undefined && data.vendorCode !== null) {
    const attemptedCode = String(data.vendorCode).trim().toUpperCase();
    if (attemptedCode && attemptedCode !== existingVendor.vendorCode) {
      const err = new Error(
        `Vendor Code is permanently locked and cannot be modified. (Current Code: "${existingVendor.vendorCode}", Attempted: "${attemptedCode}")`
      );
      err.statusCode = 400;
      err.code = 'VENDOR_CODE_IMMUTABLE';
      throw err;
    }
  }

  const merged = {
    ...existingVendor,
    ...data,
    vendorCode: existingVendor.vendorCode, // Keep vendorCode invariant
    linkedLedgerId: data.linkedLedgerId !== undefined ? data.linkedLedgerId : existingVendor.linkedLedgerId?._id,
    branchId: data.branchId !== undefined ? data.branchId : existingVendor.branchId?._id,
  };
  await validateVendorData(companyId, merged, vendorId);
  const syncOpening = resolveOpeningChange(existingVendor, data, canEditOpeningBalance);

  const safeUpdate = pickAllowedFields(data, VENDOR_WRITABLE_FIELDS);
  const updateFields = {
    ...safeUpdate,
    updatedBy: userId,
  };
  delete updateFields.linkedLedgerId;

  if (updateFields.vendorName) {
    updateFields.vendorName = updateFields.vendorName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin ? updateFields.gstin.trim().toUpperCase() : '';
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan ? updateFields.pan.trim().toUpperCase() : '';
  }

  await saveVendorChanges(companyId, existingVendor, updateFields, {
    requestedLedgerId: readRequestedLedgerId(data.linkedLedgerId),
    syncOpening,
    userId,
  });
  return await getVendorById(companyId, vendorId);
}

/**
 * Toggle vendor status between Active and Inactive.
 */
export async function toggleVendorStatus(companyId, vendorId, userId = null) {
  return withLedgerMasterLock(companyId, async () => {
    const vendor = await getVendorById(companyId, vendorId);
    const newStatus = vendor.status === 'Active' ? 'Inactive' : 'Active';
    await saveVendorChanges(companyId, vendor, { status: newStatus, updatedBy: userId }, { userId });
    return getVendorById(companyId, vendorId);
  });
}

/**
 * Delete a vendor safely.
 */
export async function deleteVendor(companyId, vendorId, userId = null) {
  const vendor = await getVendorById(companyId, vendorId);

  const ledgerNote = await deletePartyKeepLedger(companyId, 'Vendor', vendor, `vendor "${vendor.vendorName}"`);

  return {
    deleted: true,
    message: `Vendor "${vendor.vendorName}" (${vendor.vendorCode}) has been successfully deleted.${ledgerNote}`,
    vendorId,
  };
}

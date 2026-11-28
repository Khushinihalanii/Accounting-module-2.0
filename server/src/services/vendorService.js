import mongoose from 'mongoose';
import Vendor from '../models/Vendor.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';

// Regex constants for statutory and format validation
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Automatically generate the next sequential Vendor Code for a company.
 * Format: VND-0001, VND-0002, etc.
 */
export async function getNextVendorCode(companyId) {
  const prefix = 'VND';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

  const vendors = await Vendor.find(
    { companyId, vendorCode: { $regex: regex } },
    { vendorCode: 1 }
  ).lean();

  let maxNum = 0;
  for (const v of vendors) {
    const match = v.vendorCode?.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }

  const nextNum = maxNum + 1;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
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

  // 2. Vendor Code Uniqueness
  if (data.vendorCode && data.vendorCode.trim()) {
    const codeQuery = {
      companyId,
      vendorCode: data.vendorCode.trim().toUpperCase(),
    };
    if (currentVendorId) {
      codeQuery._id = { $ne: currentVendorId };
    }
    const existingCode = await Vendor.findOne(codeQuery);
    if (existingCode) {
      const err = new Error(`Vendor code "${data.vendorCode.trim().toUpperCase()}" is already assigned to another vendor.`);
      err.statusCode = 409;
      err.code = 'DUPLICATE_VENDOR_CODE';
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
 * Create a new Vendor with concurrency-safe code generation.
 */
export async function createVendor(companyId, data, userId = null) {
  await validateVendorData(companyId, data);

  let finalCode = data.vendorCode ? data.vendorCode.trim().toUpperCase() : '';
  if (!finalCode) {
    finalCode = await getNextVendorCode(companyId);
  }

  const payload = {
    ...data,
    companyId,
    vendorCode: finalCode,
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
      const vendor = new Vendor(payload);
      const saved = await vendor.save();
      return await getVendorById(companyId, saved._id);
    } catch (saveErr) {
      // Handle MongoDB E11000 duplicate key race on vendorCode
      if (saveErr.code === 11000 && saveErr.keyPattern?.vendorCode && !data.vendorCode) {
        payload.vendorCode = await getNextVendorCode(companyId);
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

  if (query.status && query.status !== 'all' && query.status !== 'All') {
    filter.status = query.status;
  }

  if (query.vendorType && query.vendorType !== 'all' && query.vendorType !== 'All') {
    filter.vendorType = query.vendorType;
  }

  if (query.branchId && query.branchId !== 'all') {
    filter.branchId = query.branchId;
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    filter.$or = [
      { vendorName: { $regex: s, $options: 'i' } },
      { legalName: { $regex: s, $options: 'i' } },
      { vendorCode: { $regex: s, $options: 'i' } },
      { contactPerson: { $regex: s, $options: 'i' } },
      { gstin: { $regex: s, $options: 'i' } },
      { pan: { $regex: s, $options: 'i' } },
      { mobile: { $regex: s, $options: 'i' } },
      { email: { $regex: s, $options: 'i' } },
      { city: { $regex: s, $options: 'i' } },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = query.sortField || 'createdAt';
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

/**
 * Update an existing vendor record.
 */
export async function updateVendor(companyId, vendorId, data, userId = null) {
  const existingVendor = await getVendorById(companyId, vendorId);
  const merged = {
    ...existingVendor,
    ...data,
    linkedLedgerId: data.linkedLedgerId !== undefined ? data.linkedLedgerId : existingVendor.linkedLedgerId?._id,
    branchId: data.branchId !== undefined ? data.branchId : existingVendor.branchId?._id,
  };
  await validateVendorData(companyId, merged, vendorId);

  const updateFields = {
    ...data,
    updatedBy: userId,
  };

  if (updateFields.vendorCode) {
    updateFields.vendorCode = updateFields.vendorCode.trim().toUpperCase();
  }
  if (updateFields.vendorName) {
    updateFields.vendorName = updateFields.vendorName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin ? updateFields.gstin.trim().toUpperCase() : '';
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan ? updateFields.pan.trim().toUpperCase() : '';
  }

  delete updateFields._id;
  delete updateFields.companyId; // Company isolation: cannot be changed
  delete updateFields.createdAt;

  await Vendor.updateOne({ _id: vendorId, companyId }, { $set: updateFields }, { runValidators: true });

  return await getVendorById(companyId, vendorId);
}

/**
 * Toggle vendor status between Active and Inactive.
 */
export async function toggleVendorStatus(companyId, vendorId, userId = null) {
  const vendor = await getVendorById(companyId, vendorId);
  const newStatus = vendor.status === 'Active' ? 'Inactive' : 'Active';

  await Vendor.updateOne(
    { _id: vendorId, companyId },
    { $set: { status: newStatus, updatedBy: userId } }
  );

  return await getVendorById(companyId, vendorId);
}

/**
 * Delete a vendor safely.
 */
export async function deleteVendor(companyId, vendorId, userId = null) {
  const vendor = await getVendorById(companyId, vendorId);

  // Perform deletion
  await Vendor.deleteOne({ _id: vendorId, companyId });

  return {
    deleted: true,
    message: `Vendor "${vendor.vendorName}" (${vendor.vendorCode}) has been successfully deleted.`,
    vendorId,
  };
}

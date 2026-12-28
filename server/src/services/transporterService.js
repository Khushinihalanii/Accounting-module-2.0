import mongoose from 'mongoose';
import Transporter from '../models/Transporter.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import CostCentre from '../models/CostCentre.js';
import MasterSequence from '../models/MasterSequence.js';
import User from '../models/User.js';
import { escapeRegex } from '../utils/regex.js';
import { pickAllowedFields, sanitizeScalarFilter, safeSortField } from '../utils/dto.js';

const TRANSPORTER_WRITABLE_FIELDS = [
  'branchId',
  'transporterName',
  'transporterType',
  'contactPerson',
  'mobile',
  'alternateMobile',
  'email',
  'address',
  'addressLine2',
  'city',
  'state',
  'stateCode',
  'pinCode',
  'country',
  'gstin',
  'pan',
  'transporterId',
  'transportMode',
  'defaultVehicleNumber',
  'freightExpenseLedgerId',
  'freightPayableLedgerId',
  'costCentreId',
  'paymentTerms',
  'status',
  'remarks',
];

const TRANSPORTER_SORT_FIELDS = ['createdAt', 'updatedAt', 'transporterName', 'transporterCode', 'status'];

// Regex constants
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const VEHICLE_REGEX = /^[A-Z0-9\-\s]{5,20}$/i;
const TRANSIN_REGEX = /^[0-9A-Z]{15}$/;

/**
 * Scan existing transporters in the company to find highest sequential number.
 */
async function getHighestExistingTransporterNumber(companyId) {
  const prefix = 'TRN';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

  const transporters = await Transporter.find(
    { companyId, transporterCode: { $regex: regex } },
    { transporterCode: 1 }
  ).lean();

  let maxNum = 0;
  for (const t of transporters) {
    const match = t.transporterCode?.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum;
}

/**
 * Preview next available sequential Transporter Code.
 * Format: TRN-0001, TRN-0002, etc.
 */
export async function getNextTransporterCode(companyId) {
  const prefix = 'TRN';
  const [seqDoc, maxExisting] = await Promise.all([
    MasterSequence.findOne({ companyId, entityType: 'Transporter' }).lean(),
    getHighestExistingTransporterNumber(companyId),
  ]);

  const currentMax = Math.max(seqDoc?.currentSequence || 0, maxExisting);
  const nextNum = currentMax + 1;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

/**
 * Atomically allocate and lock the next sequential Transporter Code.
 * Safe against concurrent requests and prevents reuse of retired codes.
 */
export async function allocateNextTransporterCode(companyId) {
  const prefix = 'TRN';
  const maxExisting = await getHighestExistingTransporterNumber(companyId);

  // 1. Ensure sequence record exists initialized to at least maxExisting
  await MasterSequence.updateOne(
    { companyId, entityType: 'Transporter' },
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
    { companyId, entityType: 'Transporter' },
    {
      $set: { prefix },
      $inc: { currentSequence: 1 },
    },
    { new: true, upsert: true }
  );

  // 3. Advance safely if counter was behind database records
  let finalNum = updatedSeq.currentSequence;
  if (finalNum <= maxExisting) {
    finalNum = maxExisting + 1;
    await MasterSequence.updateOne(
      { companyId, entityType: 'Transporter' },
      { $set: { currentSequence: finalNum } }
    );
  }

  return `${prefix}-${String(finalNum).padStart(4, '0')}`;
}

/**
 * Validate transporter input data.
 */
export async function validateTransporterData(companyId, data, currentTransporterId = null) {
  // 1. Mandatory Transporter Name
  if (data.transporterName !== undefined || !currentTransporterId) {
    if (!data.transporterName || !data.transporterName.trim()) {
      const err = new Error('Transporter name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 2. Transporter Code Immutability & Uniqueness
  if (data.transporterCode && data.transporterCode.trim()) {
    const formattedCode = data.transporterCode.trim().toUpperCase();
    if (currentTransporterId) {
      const existing = await Transporter.findById(currentTransporterId).lean();
      if (existing && formattedCode !== existing.transporterCode) {
        const err = new Error(
          `Transporter Code is permanently locked and cannot be modified. (Existing: "${existing.transporterCode}", Attempted: "${formattedCode}")`
        );
        err.statusCode = 400;
        err.code = 'TRANSPORTER_CODE_IMMUTABLE';
        throw err;
      }
    } else {
      const existingCode = await Transporter.findOne({
        companyId,
        transporterCode: formattedCode,
      });
      if (existingCode) {
        const err = new Error(`Transporter code "${formattedCode}" is already assigned to another transporter.`);
        err.statusCode = 409;
        err.code = 'DUPLICATE_TRANSPORTER_CODE';
        throw err;
      }
    }
  }

  // 3. Mobile Number Validation
  if (data.mobile && data.mobile.trim()) {
    if (!PHONE_REGEX.test(data.mobile.trim())) {
      const err = new Error('Invalid mobile number format. Please provide a valid 7 to 15 digit telephone or mobile number.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 4. Email format validation
  if (data.email && data.email.trim()) {
    if (!EMAIL_REGEX.test(data.email.trim())) {
      const err = new Error('Invalid email address format.');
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

  // 6. GSTIN Validation
  const gstin = data.gstin ? data.gstin.trim().toUpperCase() : '';
  if (gstin) {
    if (!GSTIN_REGEX.test(gstin)) {
      const err = new Error(`Invalid GSTIN format "${gstin}". Must be a valid 15-character Indian GSTIN.`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Check PAN consistency if PAN was also provided
    const panFromGstin = gstin.substring(2, 12);
    if (pan && pan !== panFromGstin) {
      const err = new Error(`PAN mismatch: PAN (${pan}) does not match PAN embedded in GSTIN (${panFromGstin}).`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Check duplicate GSTIN in the same company
    const gstinQuery = { companyId, gstin };
    if (currentTransporterId) {
      gstinQuery._id = { $ne: currentTransporterId };
    }
    const duplicateGstin = await Transporter.findOne(gstinQuery);
    if (duplicateGstin) {
      const err = new Error(`Another transporter ("${duplicateGstin.transporterName}" - ${duplicateGstin.transporterCode}) already exists with GSTIN "${gstin}".`);
      err.statusCode = 409;
      err.code = 'DUPLICATE_GSTIN';
      throw err;
    }
  }

  // 7. Transporter ID / TRANSIN Validation (Separate from GSTIN)
  const transin = data.transporterId ? data.transporterId.trim().toUpperCase() : '';
  if (transin) {
    if (!TRANSIN_REGEX.test(transin)) {
      const err = new Error(
        `Invalid Transporter ID / TRANSIN format "${transin}". E-Way Bill TRANSIN must be 15 alphanumeric characters.`
      );
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 8. Vehicle Number Format
  if (data.defaultVehicleNumber && data.defaultVehicleNumber.trim()) {
    if (!VEHICLE_REGEX.test(data.defaultVehicleNumber.trim())) {
      const err = new Error('Invalid vehicle number format. Expected format like MH-12-AB-1234 or GJ01AB1234.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 9. Accounting Ledger Validations
  if (data.freightExpenseLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.freightExpenseLedgerId)) {
      const err = new Error('Invalid format for Freight Expense Ledger ID.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }
    const expenseLedger = await Ledger.findOne({ _id: data.freightExpenseLedgerId, company: companyId });
    if (!expenseLedger) {
      const err = new Error('Selected Freight Expense Ledger does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'LEDGER_NOT_FOUND';
      throw err;
    }
  }

  if (data.freightPayableLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.freightPayableLedgerId)) {
      const err = new Error('Invalid format for Freight Payable Ledger ID.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }
    const payableLedger = await Ledger.findOne({ _id: data.freightPayableLedgerId, company: companyId });
    if (!payableLedger) {
      const err = new Error('Selected Freight Payable Ledger does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'LEDGER_NOT_FOUND';
      throw err;
    }
  }

  // 10. Cost Centre Validation
  if (data.costCentreId) {
    if (!mongoose.Types.ObjectId.isValid(data.costCentreId)) {
      const err = new Error('Invalid format for Cost Centre ID.');
      err.statusCode = 400;
      err.code = 'INVALID_COST_CENTRE_ID';
      throw err;
    }
    const costCentre = await CostCentre.findOne({ _id: data.costCentreId, company: companyId });
    if (!costCentre) {
      const err = new Error('Selected Cost Centre does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'COST_CENTRE_NOT_FOUND';
      throw err;
    }
  }

  // 11. Branch Validation
  if (data.branchId) {
    if (!mongoose.Types.ObjectId.isValid(data.branchId)) {
      const err = new Error('Invalid format for Branch ID.');
      err.statusCode = 400;
      err.code = 'INVALID_BRANCH_ID';
      throw err;
    }
    const branch = await Branch.findOne({ _id: data.branchId, company: companyId });
    if (!branch) {
      const err = new Error('Selected Branch does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'BRANCH_NOT_FOUND';
      throw err;
    }
  }
}

/**
 * Create a new Transporter with atomic sequential code generation.
 */
export async function createTransporter(companyId, data, userId = null) {
  await validateTransporterData(companyId, data);

  const assignedCode = await allocateNextTransporterCode(companyId);

  const safeInput = pickAllowedFields(data, TRANSPORTER_WRITABLE_FIELDS);

  const payload = {
    ...safeInput,
    companyId,
    transporterCode: assignedCode,
    transporterName: data.transporterName.trim(),
    gstin: data.gstin ? data.gstin.trim().toUpperCase() : '',
    pan: data.pan ? data.pan.trim().toUpperCase() : (data.gstin ? data.gstin.trim().toUpperCase().substring(2, 12) : ''),
    transporterId: data.transporterId ? data.transporterId.trim().toUpperCase() : '',
    defaultVehicleNumber: data.defaultVehicleNumber ? data.defaultVehicleNumber.trim().toUpperCase() : '',
    address: data.address ? data.address.trim() : (data.addressLine1 ? data.addressLine1.trim() : ''),
    status: data.status || 'Active',
    createdBy: userId,
    updatedBy: userId,
  };

  const maxAttempts = 3;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const transporter = new Transporter(payload);
      const saved = await transporter.save();
      return await getTransporterById(companyId, saved._id);
    } catch (saveErr) {
      if (saveErr.code === 11000 && saveErr.keyPattern?.transporterCode) {
        payload.transporterCode = await allocateNextTransporterCode(companyId);
        continue;
      }
      throw saveErr;
    }
  }

  throw new Error('Failed to allocate a unique transporter code after multiple attempts. Please try again.');
}

/**
 * List transporters with filtering, search, and pagination.
 */
export async function listTransporters(companyId, query = {}) {
  const filter = { companyId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'all' && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const transporterTypeFilter = sanitizeScalarFilter(query.transporterType);
  if (transporterTypeFilter && transporterTypeFilter !== 'all' && transporterTypeFilter !== 'All') {
    filter.transporterType = transporterTypeFilter;
  }

  const transportModeFilter = sanitizeScalarFilter(query.transportMode);
  if (transportModeFilter && transportModeFilter !== 'all' && transportModeFilter !== 'All') {
    filter.transportMode = transportModeFilter;
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'all' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = branchFilter;
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    filter.$or = [
      { transporterName: { $regex: safeSearch, $options: 'i' } },
      { transporterCode: { $regex: safeSearch, $options: 'i' } },
      { contactPerson: { $regex: safeSearch, $options: 'i' } },
      { mobile: { $regex: safeSearch, $options: 'i' } },
      { email: { $regex: safeSearch, $options: 'i' } },
      { gstin: { $regex: safeSearch, $options: 'i' } },
      { pan: { $regex: safeSearch, $options: 'i' } },
      { transporterId: { $regex: safeSearch, $options: 'i' } },
      { defaultVehicleNumber: { $regex: safeSearch, $options: 'i' } },
      { city: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = safeSortField(query.sortField, TRANSPORTER_SORT_FIELDS, 'createdAt');
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder, _id: sortOrder };

  const [transporters, totalCount, statsAgg] = await Promise.all([
    Transporter.find(filter)
      .populate('freightExpenseLedgerId', 'name code accountType')
      .populate('freightPayableLedgerId', 'name code accountType')
      .populate('costCentreId', 'name code')
      .populate('branchId', 'name code city state')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Transporter.countDocuments(filter),
    Transporter.aggregate([
      { $match: { companyId: new mongoose.Types.ObjectId(companyId) } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } },
          inactive: { $sum: { $cond: [{ $eq: ['$status', 'Inactive'] }, 1, 0] } },
          roadCount: { $sum: { $cond: [{ $eq: ['$transportMode', 'Road'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const stats = statsAgg[0] || {
    total: 0,
    active: 0,
    inactive: 0,
    roadCount: 0,
  };

  return {
    transporters,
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
 * Get single transporter by ID.
 */
export async function getTransporterById(companyId, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid transporter ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const transporter = await Transporter.findOne({ _id: id, companyId })
    .populate('freightExpenseLedgerId', 'name code accountType group')
    .populate('freightPayableLedgerId', 'name code accountType group')
    .populate('costCentreId', 'name code category')
    .populate('branchId', 'name code city state')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!transporter) {
    const err = new Error('Transporter not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return transporter;
}

/**
 * Update an existing Transporter.
 * Permanently locks transporterCode and companyId.
 */
export async function updateTransporter(companyId, id, data, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid transporter ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const existing = await Transporter.findOne({ _id: id, companyId });
  if (!existing) {
    const err = new Error('Transporter not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  await validateTransporterData(companyId, data, id);

  const updateFields = pickAllowedFields(data, TRANSPORTER_WRITABLE_FIELDS);

  if (updateFields.transporterName) {
    updateFields.transporterName = updateFields.transporterName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin.trim().toUpperCase();
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan.trim().toUpperCase();
  }
  if (updateFields.transporterId !== undefined) {
    updateFields.transporterId = updateFields.transporterId.trim().toUpperCase();
  }
  if (updateFields.defaultVehicleNumber !== undefined) {
    updateFields.defaultVehicleNumber = updateFields.defaultVehicleNumber.trim().toUpperCase();
  }
  if (typeof data.addressLine1 === 'string' && data.addressLine1 && !updateFields.address) {
    updateFields.address = data.addressLine1.trim();
  }

  updateFields.updatedBy = userId;

  const updated = await Transporter.findOneAndUpdate(
    { _id: id, companyId },
    { $set: updateFields },
    { new: true, runValidators: true }
  )
    .populate('freightExpenseLedgerId', 'name code accountType')
    .populate('freightPayableLedgerId', 'name code accountType')
    .populate('costCentreId', 'name code')
    .populate('branchId', 'name code city state')
    .lean();

  return updated;
}

/**
 * Toggle status between Active and Inactive.
 */
export async function toggleTransporterStatus(companyId, id, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid transporter ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const transporter = await Transporter.findOne({ _id: id, companyId });
  if (!transporter) {
    const err = new Error('Transporter not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  transporter.status = transporter.status === 'Active' ? 'Inactive' : 'Active';
  transporter.updatedBy = userId;
  await transporter.save();

  return transporter;
}

/**
 * Delete a transporter safely.
 */
export async function deleteTransporter(companyId, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid transporter ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const transporter = await Transporter.findOne({ _id: id, companyId });
  if (!transporter) {
    const err = new Error('Transporter not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  await Transporter.deleteOne({ _id: id, companyId });
  return { message: `Transporter "${transporter.transporterName}" (${transporter.transporterCode}) removed successfully.` };
}

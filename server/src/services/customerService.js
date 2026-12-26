import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import { getPartyOutstanding } from './outstandingService.js';
import {
  getNextCustomerCode,
  allocateNextCustomerCode,
  resolveOpeningChange,
} from './partySyncService.js';
import { withLedgerMasterLock } from './ledgerService.js';
import {
  assertMayEnterOpening,
  deletePartyKeepLedger,
  readRequestedLedgerId,
  savePartyWithLedger,
} from './partyLedgerService.js';
import { escapeRegex } from '../utils/regex.js';
import { pickAllowedFields, sanitizeScalarFilter, safeSortField } from '../utils/dto.js';

const CUSTOMER_WRITABLE_FIELDS = [
  'branchId',
  'customerName',
  'legalName',
  'customerType',
  'isMainBuyer',
  'mainBuyerId',
  'subBuyerType',
  'territory',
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

const CUSTOMER_SORT_FIELDS = ['createdAt', 'updatedAt', 'customerName', 'customerCode', 'status', 'openingBalance'];

export { getNextCustomerCode, allocateNextCustomerCode };

// Regex constants for statutory and format validation
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Validate customer input data strictly against ERP accounting rules.
 */
export async function validateCustomerData(companyId, data, currentCustomerId = null) {
  // 1. Mandatory Customer Name
  if (data.customerName !== undefined || !currentCustomerId) {
    if (!data.customerName || !data.customerName.trim()) {
      const err = new Error('Customer display name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 2. Customer Code Uniqueness & Immutability validation
  if (data.customerCode && data.customerCode.trim()) {
    const formattedCode = data.customerCode.trim().toUpperCase();
    if (currentCustomerId) {
      // In update mode: customerCode must match the existing record; cannot be altered
      const existingCustomer = await Customer.findById(currentCustomerId).lean();
      if (existingCustomer && formattedCode !== existingCustomer.customerCode) {
        const err = new Error(
          `Customer Code is permanently locked and cannot be modified. (Existing: "${existingCustomer.customerCode}", Attempted: "${formattedCode}")`
        );
        err.statusCode = 400;
        err.code = 'CUSTOMER_CODE_IMMUTABLE';
        throw err;
      }
    } else {
      const existingCode = await Customer.findOne({
        companyId,
        customerCode: formattedCode,
      });
      if (existingCode) {
        const err = new Error(`Customer code "${formattedCode}" is already assigned to another customer.`);
        err.statusCode = 409;
        err.code = 'DUPLICATE_CUSTOMER_CODE';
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

  if (['Regular', 'Composition', 'Registered'].includes(regType)) {
    if (!gstin) {
      const err = new Error(`GSTIN is mandatory for "${regType}" registered customers.`);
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
    if (currentCustomerId) {
      gstinQuery._id = { $ne: currentCustomerId };
    }
    const duplicateGstin = await Customer.findOne(gstinQuery);
    if (duplicateGstin) {
      const err = new Error(`GSTIN "${gstin}" is already registered under customer "${duplicateGstin.customerName}" (${duplicateGstin.customerCode}).`);
      err.statusCode = 409;
      err.code = 'DUPLICATE_GSTIN';
      throw err;
    }
  }

  // 7. Linked Ledger validation
  if (data.linkedLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.linkedLedgerId)) {
      const err = new Error('Invalid linked ledger ID format.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }

    const ledger = await Ledger.findOne({
      _id: data.linkedLedgerId,
      company: companyId,
    }).populate('group', 'name nature');

    if (!ledger) {
      const err = new Error(`Linked ledger with ID "${data.linkedLedgerId}" does not exist in this company.`);
      err.statusCode = 404;
      err.code = 'LEDGER_NOT_FOUND';
      throw err;
    }
  }

  // 8. Branch validation
  if (data.branchId) {
    if (!mongoose.Types.ObjectId.isValid(data.branchId)) {
      const err = new Error('Invalid branch ID format.');
      err.statusCode = 400;
      err.code = 'INVALID_BRANCH_ID';
      throw err;
    }

    const branch = await Branch.findOne({
      _id: data.branchId,
      company: companyId,
    });
    if (!branch) {
      const err = new Error(`Branch with ID "${data.branchId}" does not exist in this company.`);
      err.statusCode = 404;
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

  // 10. Buyer Hierarchy Validation
  if (data.isMainBuyer && data.mainBuyerId) {
    const err = new Error('A customer marked as Main Buyer cannot be linked as a Sub-Buyer to another Main Buyer.');
    err.statusCode = 400;
    err.code = 'INVALID_HIERARCHY';
    throw err;
  }

  if (data.mainBuyerId) {
    if (!mongoose.Types.ObjectId.isValid(data.mainBuyerId)) {
      const err = new Error('Invalid Main Buyer ID format.');
      err.statusCode = 400;
      err.code = 'INVALID_BUYER_ID';
      throw err;
    }

    if (currentCustomerId && String(currentCustomerId) === String(data.mainBuyerId)) {
      const err = new Error('A customer cannot be mapped as a Sub-Buyer to itself.');
      err.statusCode = 400;
      err.code = 'CIRCULAR_HIERARCHY';
      throw err;
    }

    const parent = await Customer.findOne({ _id: data.mainBuyerId, companyId });
    if (!parent) {
      const err = new Error('The selected Main Buyer does not exist in this company.');
      err.statusCode = 404;
      err.code = 'BUYER_NOT_FOUND';
      throw err;
    }

    if (!parent.isMainBuyer) {
      // Auto-flag parent as Main Buyer if not already marked
      await Customer.updateOne({ _id: parent._id }, { $set: { isMainBuyer: true } });
    }
  }
}

/**
 * Create a new Customer with concurrency-safe atomic code generation, together with its ledger
 * under Sundry Debtors.
 */
export async function createCustomer(companyId, data, userId = null, options = {}) {
  return withLedgerMasterLock(companyId, () => createCustomerLocked(companyId, data, userId, options));
}

async function createCustomerLocked(companyId, data, userId, { canEditOpeningBalance = true } = {}) {
  await validateCustomerData(companyId, data);
  assertMayEnterOpening(data, canEditOpeningBalance);

  // Customer Code is always auto-assigned from the atomic sequence counter and permanently locked
  const assignedCode = await allocateNextCustomerCode(companyId);

  const safeInput = pickAllowedFields(data, CUSTOMER_WRITABLE_FIELDS);

  const payload = {
    ...safeInput,
    companyId,
    linkedLedgerId: null, // set together with the ledger when the record is saved
    customerCode: assignedCode, // Strictly enforce auto-assigned sequence code
    customerName: data.customerName.trim(),
    legalName: data.legalName ? data.legalName.trim() : '',
    gstin: data.gstin ? data.gstin.trim().toUpperCase() : '',
    pan: data.pan ? data.pan.trim().toUpperCase() : (data.gstin ? data.gstin.trim().toUpperCase().substring(2, 12) : ''),
    stateCode: data.stateCode ? data.stateCode.trim() : (data.gstin ? data.gstin.trim().substring(0, 2) : ''),
    openingBalanceType: data.openingBalanceType || 'Dr',
    status: data.status || 'Active',
    createdBy: userId,
    updatedBy: userId,
  };

  const maxAttempts = 3;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const { saved } = await savePartyWithLedger(companyId, 'Customer', {
        party: new Customer(payload).toObject(),
        requestedLedgerId: readRequestedLedgerId(data.linkedLedgerId),
        syncOpening: Number(data.openingBalance) > 0,
        isNew: true,
        userId,
        save: ({ session, link }) => new Customer({ ...payload, ...link }).save(session ? { session } : undefined),
      });
      return await getCustomerById(companyId, saved._id);
    } catch (saveErr) {
      // Handle MongoDB E11000 duplicate key race on customerCode
      if (saveErr.code === 11000 && saveErr.keyPattern?.customerCode) {
        payload.customerCode = await allocateNextCustomerCode(companyId);
        continue;
      }
      throw saveErr;
    }
  }

  throw new Error('Failed to assign a unique customer code after multiple attempts. Please try again.');
}

/**
 * List customers with rich filtering, search, pagination, and KPI statistics.
 */
export async function listCustomers(companyId, query = {}) {
  const filter = { companyId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'all' && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const customerTypeFilter = sanitizeScalarFilter(query.customerType);
  if (customerTypeFilter && customerTypeFilter !== 'all' && customerTypeFilter !== 'All') {
    filter.customerType = customerTypeFilter;
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'all' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = branchFilter;
  }

  // Hierarchy Filters
  if (query.isMainBuyer !== undefined && query.isMainBuyer !== 'all') {
    filter.isMainBuyer = query.isMainBuyer === 'true' || query.isMainBuyer === true;
  }
  const mainBuyerFilter = sanitizeScalarFilter(query.mainBuyerId);
  if (mainBuyerFilter && mainBuyerFilter !== 'all' && mongoose.Types.ObjectId.isValid(mainBuyerFilter)) {
    filter.mainBuyerId = new mongoose.Types.ObjectId(mainBuyerFilter);
  }
  if (query.hierarchyFilter === 'main_only') {
    filter.isMainBuyer = true;
  } else if (query.hierarchyFilter === 'sub_only') {
    filter.mainBuyerId = { $ne: null };
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    filter.$or = [
      { customerName: { $regex: safeSearch, $options: 'i' } },
      { legalName: { $regex: safeSearch, $options: 'i' } },
      { customerCode: { $regex: safeSearch, $options: 'i' } },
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

  const sortField = safeSortField(query.sortField, CUSTOMER_SORT_FIELDS, 'createdAt');
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder };

  const [customers, totalCount, statsAgg] = await Promise.all([
    Customer.find(filter)
      .populate('linkedLedgerId', 'name code accountType group')
      .populate('branchId', 'name code')
      .populate('mainBuyerId', 'customerName customerCode customerType territory')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Customer.countDocuments(filter),
    Customer.aggregate([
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
    customers,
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
 * Retrieve a customer by ID with populated references.
 */
export async function getCustomerById(companyId, customerId) {
  if (!mongoose.Types.ObjectId.isValid(customerId)) {
    const err = new Error('Invalid customer ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const customer = await Customer.findOne({ _id: customerId, companyId })
    .populate('linkedLedgerId', 'name code accountType group openingBalance openingBalanceType')
    .populate('branchId', 'name code city state')
    .populate('mainBuyerId', 'customerName customerCode customerType territory')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!customer) {
    const err = new Error(`Customer with ID "${customerId}" was not found.`);
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return customer;
}

/** Stores the changed fields and brings the customer's ledger in line in the same transaction. */
function saveCustomerChanges(companyId, customer, updateFields, options = {}) {
  return savePartyWithLedger(companyId, 'Customer', {
    ...options,
    party: { ...customer, ...updateFields },
    save: async ({ session, link }) => {
      const filter = { _id: customer._id, companyId };
      await Customer.updateOne(filter, { $set: { ...updateFields, ...link } }, { runValidators: true, ...(session ? { session } : {}) });
      return Customer.findOne(filter, null, session ? { session } : undefined).lean();
    },
  });
}

/**
 * Update an existing customer record.
 */
export async function updateCustomer(companyId, customerId, data, userId = null, options = {}) {
  return withLedgerMasterLock(companyId, () => updateCustomerLocked(companyId, customerId, data, userId, options));
}

async function updateCustomerLocked(companyId, customerId, data, userId, { canEditOpeningBalance = true } = {}) {
  const existingCustomer = await getCustomerById(companyId, customerId);

  // Strict immutability protection: reject any attempt to modify customerCode
  if (data.customerCode !== undefined && data.customerCode !== null) {
    const attemptedCode = String(data.customerCode).trim().toUpperCase();
    if (attemptedCode && attemptedCode !== existingCustomer.customerCode) {
      const err = new Error(
        `Customer Code is permanently locked and cannot be modified. (Current Code: "${existingCustomer.customerCode}", Attempted: "${attemptedCode}")`
      );
      err.statusCode = 400;
      err.code = 'CUSTOMER_CODE_IMMUTABLE';
      throw err;
    }
  }

  const merged = {
    ...existingCustomer,
    ...data,
    customerCode: existingCustomer.customerCode, // Keep customerCode invariant
    linkedLedgerId: data.linkedLedgerId !== undefined ? data.linkedLedgerId : existingCustomer.linkedLedgerId?._id,
    branchId: data.branchId !== undefined ? data.branchId : existingCustomer.branchId?._id,
  };
  await validateCustomerData(companyId, merged, customerId);
  const syncOpening = resolveOpeningChange(existingCustomer, data, canEditOpeningBalance);

  const safeUpdate = pickAllowedFields(data, CUSTOMER_WRITABLE_FIELDS);
  const updateFields = {
    ...safeUpdate,
    updatedBy: userId,
  };
  delete updateFields.linkedLedgerId;

  if (updateFields.customerName) {
    updateFields.customerName = updateFields.customerName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin ? updateFields.gstin.trim().toUpperCase() : '';
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan ? updateFields.pan.trim().toUpperCase() : '';
  }

  await saveCustomerChanges(companyId, existingCustomer, updateFields, {
    requestedLedgerId: readRequestedLedgerId(data.linkedLedgerId),
    syncOpening,
    userId,
  });
  return await getCustomerById(companyId, customerId);
}

/**
 * Toggle customer status between Active and Inactive.
 */
export async function toggleCustomerStatus(companyId, customerId, userId = null) {
  return withLedgerMasterLock(companyId, async () => {
    const customer = await getCustomerById(companyId, customerId);
    const newStatus = customer.status === 'Active' ? 'Inactive' : 'Active';
    await saveCustomerChanges(companyId, customer, { status: newStatus, updatedBy: userId }, { userId });
    return getCustomerById(companyId, customerId);
  });
}

/**
 * Delete a customer safely while preserving sequence numbering and hierarchy integrity.
 */
export async function deleteCustomer(companyId, customerId, userId = null) {
  const customer = await getCustomerById(companyId, customerId);

  // Check if any Sub-Buyers are mapped to this Customer
  const hasSubBuyers = await Customer.findOne({ companyId, mainBuyerId: customerId });
  if (hasSubBuyers) {
    const err = new Error(
      `Cannot delete Main Buyer "${customer.customerName}" because one or more Sub-Buyers are linked to it. Please reassign or remove the sub-buyers first.`
    );
    err.statusCode = 400;
    err.code = 'SUB_BUYERS_EXIST';
    throw err;
  }

  const ledgerNote = await deletePartyKeepLedger(companyId, 'Customer', customer, `customer "${customer.customerName}"`);

  return {
    deleted: true,
    message: `Customer "${customer.customerName}" (${customer.customerCode}) has been successfully deleted.${ledgerNote}`,
    customerId,
  };
}

/**
 * Fetch all Sub-Buyers mapped to a specific Main Buyer, with live outstanding balances.
 */
export async function getSubBuyers(companyId, mainBuyerId) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const mId = new mongoose.Types.ObjectId(mainBuyerId);

  const mainBuyer = await Customer.findOne({ _id: mId, companyId: cId })
    .populate('linkedLedgerId', 'name code openingBalance openingBalanceType')
    .lean();

  if (!mainBuyer) {
    const err = new Error('Main Buyer not found.');
    err.statusCode = 404;
    err.code = 'BUYER_NOT_FOUND';
    throw err;
  }

  const subBuyers = await Customer.find({ companyId: cId, mainBuyerId: mId })
    .populate('linkedLedgerId', 'name code openingBalance openingBalanceType')
    .populate('branchId', 'name code')
    .sort({ customerName: 1 })
    .lean();

  // Attach live outstanding balances
  const enrichedSubBuyers = await Promise.all(
    subBuyers.map(async (sb) => {
      let liveOutstanding = null;
      if (sb.linkedLedgerId?._id) {
        try {
          const outData = await getPartyOutstanding(cId, sb.linkedLedgerId._id);
          liveOutstanding = {
            totalOutstanding: outData.totalOutstanding || 0,
            totalAdvances: outData.totalAdvances || 0,
            netOutstanding: outData.netOutstanding || 0,
            closingBalance: outData.closingBalance || 0,
            closingBalanceType: outData.closingBalanceType || 'Dr',
            openBillsCount: (outData.openBills || []).length,
          };
        } catch (e) {
          console.warn(`Could not fetch live outstanding for sub-buyer ${sb.customerCode}:`, e.message);
        }
      }
      return {
        ...sb,
        liveOutstanding: liveOutstanding || {
          totalOutstanding: sb.openingBalance || 0,
          totalAdvances: 0,
          netOutstanding: sb.openingBalance || 0,
          closingBalance: sb.openingBalance || 0,
          closingBalanceType: sb.openingBalanceType || 'Dr',
          openBillsCount: 0,
        },
      };
    })
  );

  return {
    mainBuyer: {
      _id: mainBuyer._id,
      customerName: mainBuyer.customerName,
      customerCode: mainBuyer.customerCode,
      isMainBuyer: true,
      territory: mainBuyer.territory || '',
    },
    subBuyers: enrichedSubBuyers,
    totalCount: enrichedSubBuyers.length,
  };
}

/**
 * Compute consolidated balances across Main Buyer and all linked Sub-Buyers.
 */
export async function getConsolidatedBuyerBalance(companyId, mainBuyerId) {
  const { mainBuyer, subBuyers } = await getSubBuyers(companyId, mainBuyerId);

  // Compute Main Buyer's own live outstanding if it has a linked ledger
  let mainBuyerOutstanding = {
    totalOutstanding: 0,
    totalAdvances: 0,
    netOutstanding: 0,
    closingBalance: 0,
    closingBalanceType: 'Dr',
    openBillsCount: 0,
  };

  const mainDoc = await Customer.findOne({ _id: mainBuyer._id, companyId })
    .populate('linkedLedgerId')
    .lean();

  if (mainDoc?.linkedLedgerId?._id) {
    try {
      const outData = await getPartyOutstanding(companyId, mainDoc.linkedLedgerId._id);
      mainBuyerOutstanding = {
        totalOutstanding: outData.totalOutstanding || 0,
        totalAdvances: outData.totalAdvances || 0,
        netOutstanding: outData.netOutstanding || 0,
        closingBalance: outData.closingBalance || 0,
        closingBalanceType: outData.closingBalanceType || 'Dr',
        openBillsCount: (outData.openBills || []).length,
      };
    } catch (e) {
      mainBuyerOutstanding.netOutstanding = mainDoc.openingBalance || 0;
    }
  }

  // Aggregate consolidated figures
  let consolidatedTotalOutstanding = mainBuyerOutstanding.totalOutstanding;
  let consolidatedTotalAdvances = mainBuyerOutstanding.totalAdvances;
  let consolidatedNetOutstanding = mainBuyerOutstanding.netOutstanding;
  let consolidatedOpenBillsCount = mainBuyerOutstanding.openBillsCount;

  for (const sb of subBuyers) {
    const lo = sb.liveOutstanding;
    consolidatedTotalOutstanding += lo.totalOutstanding;
    consolidatedTotalAdvances += lo.totalAdvances;
    consolidatedNetOutstanding += lo.netOutstanding;
    consolidatedOpenBillsCount += lo.openBillsCount;
  }

  return {
    mainBuyer,
    mainBuyerOwnBalance: mainBuyerOutstanding,
    subBuyersCount: subBuyers.length,
    subBuyersBalances: subBuyers.map((sb) => ({
      _id: sb._id,
      customerName: sb.customerName,
      customerCode: sb.customerCode,
      subBuyerType: sb.subBuyerType || 'Individual Trader',
      territory: sb.territory || '',
      linkedLedger: sb.linkedLedgerId?.name || null,
      balance: sb.liveOutstanding,
    })),
    consolidated: {
      totalOutstanding: Math.round(consolidatedTotalOutstanding * 100) / 100,
      totalAdvances: Math.round(consolidatedTotalAdvances * 100) / 100,
      netOutstanding: Math.round(consolidatedNetOutstanding * 100) / 100,
      openBillsCount: consolidatedOpenBillsCount,
    },
  };
}

/**
 * Retrieve the complete Buyer Hierarchy tree for a company.
 */
export async function getBuyerHierarchy(companyId) {
  const cId = new mongoose.Types.ObjectId(companyId);

  // 1. Fetch all Main Buyers
  const mainBuyers = await Customer.find({ companyId: cId, isMainBuyer: true })
    .populate('linkedLedgerId', 'name code')
    .populate('branchId', 'name code')
    .sort({ customerName: 1 })
    .lean();

  // 2. Fetch all Sub-Buyers
  const subBuyers = await Customer.find({ companyId: cId, mainBuyerId: { $ne: null } })
    .populate('linkedLedgerId', 'name code')
    .populate('branchId', 'name code')
    .sort({ customerName: 1 })
    .lean();

  // Group sub-buyers under their main buyers
  const subBuyerMap = new Map();
  for (const sb of subBuyers) {
    const parentId = sb.mainBuyerId.toString();
    if (!subBuyerMap.has(parentId)) {
      subBuyerMap.set(parentId, []);
    }
    subBuyerMap.get(parentId).push(sb);
  }

  const hierarchy = mainBuyers.map((mb) => {
    const children = subBuyerMap.get(mb._id.toString()) || [];
    return {
      ...mb,
      subBuyers: children,
      subBuyersCount: children.length,
    };
  });

  // 3. Standalone buyers (neither main buyer nor sub-buyer)
  const standaloneBuyers = await Customer.find({
    companyId: cId,
    isMainBuyer: false,
    mainBuyerId: null,
  })
    .populate('linkedLedgerId', 'name code')
    .populate('branchId', 'name code')
    .sort({ customerName: 1 })
    .lean();

  return {
    mainBuyers: hierarchy,
    standaloneBuyers,
    totalMainBuyers: mainBuyers.length,
    totalSubBuyers: subBuyers.length,
    totalStandaloneBuyers: standaloneBuyers.length,
  };
}

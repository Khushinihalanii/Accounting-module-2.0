import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import MasterSequence from '../models/MasterSequence.js';
import { getPartyOutstanding } from './outstandingService.js';

// Regex constants for statutory and format validation
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Scan existing customers in the company to find the highest sequential number.
 */
async function getHighestExistingCustomerNumber(companyId) {
  const prefix = 'CUST';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

  const customers = await Customer.find(
    { companyId, customerCode: { $regex: regex } },
    { customerCode: 1 }
  ).lean();

  let maxNum = 0;
  for (const c of customers) {
    const match = c.customerCode?.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum;
}

/**
 * Preview the next available sequential Customer Code without incrementing the persistent sequence.
 * Format: CUST-0001, CUST-0002, etc.
 */
export async function getNextCustomerCode(companyId) {
  const prefix = 'CUST';
  const [seqDoc, maxExisting] = await Promise.all([
    MasterSequence.findOne({ companyId, entityType: 'Customer' }).lean(),
    getHighestExistingCustomerNumber(companyId),
  ]);

  const currentMax = Math.max(seqDoc?.currentSequence || 0, maxExisting);
  const nextNum = currentMax + 1;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

/**
 * Atomically allocate and lock the next sequential Customer Code for creation.
 * Guaranteed uniqueness, safe against concurrency, and guarantees deleted/inactive
 * customer codes are NEVER reused.
 */
export async function allocateNextCustomerCode(companyId) {
  const prefix = 'CUST';
  const maxExisting = await getHighestExistingCustomerNumber(companyId);

  // 1. Ensure sequence record exists initialized to at least maxExisting
  await MasterSequence.updateOne(
    { companyId, entityType: 'Customer' },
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
    { companyId, entityType: 'Customer' },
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
      { companyId, entityType: 'Customer' },
      { $set: { currentSequence: finalNum } }
    );
  }

  return `${prefix}-${String(finalNum).padStart(4, '0')}`;
}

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
 * Create a new Customer with concurrency-safe atomic code generation.
 */
export async function createCustomer(companyId, data, userId = null) {
  await validateCustomerData(companyId, data);

  // Customer Code is always auto-assigned from the atomic sequence counter and permanently locked
  const assignedCode = await allocateNextCustomerCode(companyId);

  const payload = {
    ...data,
    companyId,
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
      const customer = new Customer(payload);
      const saved = await customer.save();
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

  if (query.status && query.status !== 'all' && query.status !== 'All') {
    filter.status = query.status;
  }

  if (query.customerType && query.customerType !== 'all' && query.customerType !== 'All') {
    filter.customerType = query.customerType;
  }

  if (query.branchId && query.branchId !== 'all') {
    filter.branchId = query.branchId;
  }

  // Hierarchy Filters
  if (query.isMainBuyer !== undefined && query.isMainBuyer !== 'all') {
    filter.isMainBuyer = query.isMainBuyer === 'true' || query.isMainBuyer === true;
  }
  if (query.mainBuyerId && query.mainBuyerId !== 'all') {
    filter.mainBuyerId = new mongoose.Types.ObjectId(query.mainBuyerId);
  }
  if (query.hierarchyFilter === 'main_only') {
    filter.isMainBuyer = true;
  } else if (query.hierarchyFilter === 'sub_only') {
    filter.mainBuyerId = { $ne: null };
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    filter.$or = [
      { customerName: { $regex: s, $options: 'i' } },
      { legalName: { $regex: s, $options: 'i' } },
      { customerCode: { $regex: s, $options: 'i' } },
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

/**
 * Update an existing customer record.
 */
export async function updateCustomer(companyId, customerId, data, userId = null) {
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

  const updateFields = {
    ...data,
    updatedBy: userId,
  };

  // Permanently lock: NEVER allow customerCode to be modified
  delete updateFields.customerCode;
  delete updateFields._id;
  delete updateFields.companyId; // Company isolation: cannot be changed
  delete updateFields.createdAt;

  if (updateFields.customerName) {
    updateFields.customerName = updateFields.customerName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin ? updateFields.gstin.trim().toUpperCase() : '';
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan ? updateFields.pan.trim().toUpperCase() : '';
  }

  await Customer.updateOne({ _id: customerId, companyId }, { $set: updateFields }, { runValidators: true });

  return await getCustomerById(companyId, customerId);
}

/**
 * Toggle customer status between Active and Inactive.
 */
export async function toggleCustomerStatus(companyId, customerId, userId = null) {
  const customer = await getCustomerById(companyId, customerId);
  const newStatus = customer.status === 'Active' ? 'Inactive' : 'Active';

  await Customer.updateOne(
    { _id: customerId, companyId },
    { $set: { status: newStatus, updatedBy: userId } }
  );

  return await getCustomerById(companyId, customerId);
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

  // Perform deletion
  await Customer.deleteOne({ _id: customerId, companyId });

  return {
    deleted: true,
    message: `Customer "${customer.customerName}" (${customer.customerCode}) has been successfully deleted.`,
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

import mongoose from 'mongoose';
import Agent from '../models/Agent.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import CostCentre from '../models/CostCentre.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import MasterSequence from '../models/MasterSequence.js';
import User from '../models/User.js';
import { escapeRegex } from '../utils/regex.js';
import { pickAllowedFields, sanitizeScalarFilter, safeSortField } from '../utils/dto.js';

const AGENT_WRITABLE_FIELDS = [
  'branchId',
  'agentName',
  'agentType',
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
  'pan',
  'gstin',
  'commissionType',
  'commissionRate',
  'fixedCommissionAmount',
  'commissionBasis',
  'tdsApplicable',
  'tdsSection',
  'tdsRate',
  'tdsThreshold',
  'tdsConfigurationId',
  'effectiveFrom',
  'effectiveTo',
  'commissionExpenseLedgerId',
  'agentPayableLedgerId',
  'tdsPayableLedgerId',
  'costCentreId',
  'paymentTerms',
  'status',
  'remarks',
];

const AGENT_SORT_FIELDS = ['createdAt', 'updatedAt', 'agentName', 'agentCode', 'status', 'commissionRate'];

// Regex constants
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Scan existing agents in the company to find highest sequential number.
 */
async function getHighestExistingAgentNumber(companyId) {
  const prefix = 'AGT';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

  const agents = await Agent.find(
    { companyId, agentCode: { $regex: regex } },
    { agentCode: 1 }
  ).lean();

  let maxNum = 0;
  for (const a of agents) {
    const match = a.agentCode?.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum;
}

/**
 * Preview next available sequential Agent Code.
 * Format: AGT-0001, AGT-0002, etc.
 */
export async function getNextAgentCode(companyId) {
  const prefix = 'AGT';
  const [seqDoc, maxExisting] = await Promise.all([
    MasterSequence.findOne({ companyId, entityType: 'Agent' }).lean(),
    getHighestExistingAgentNumber(companyId),
  ]);

  const currentMax = Math.max(seqDoc?.currentSequence || 0, maxExisting);
  const nextNum = currentMax + 1;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

/**
 * Atomically allocate and lock the next sequential Agent Code.
 * Concurrency-safe and never reuses retired codes.
 */
export async function allocateNextAgentCode(companyId) {
  const prefix = 'AGT';
  const maxExisting = await getHighestExistingAgentNumber(companyId);

  // 1. Ensure sequence record exists initialized to at least maxExisting
  await MasterSequence.updateOne(
    { companyId, entityType: 'Agent' },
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
    { companyId, entityType: 'Agent' },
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
      { companyId, entityType: 'Agent' },
      { $set: { currentSequence: finalNum } }
    );
  }

  return `${prefix}-${String(finalNum).padStart(4, '0')}`;
}

/**
 * Validate agent input data strictly.
 */
export async function validateAgentData(companyId, data, currentAgentId = null) {
  // 1. Mandatory Agent Name
  if (data.agentName !== undefined || !currentAgentId) {
    if (!data.agentName || !data.agentName.trim()) {
      const err = new Error('Agent / Broker name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  // 2. Agent Code Immutability & Uniqueness
  if (data.agentCode && data.agentCode.trim()) {
    const formattedCode = data.agentCode.trim().toUpperCase();
    if (currentAgentId) {
      const existing = await Agent.findById(currentAgentId).lean();
      if (existing && formattedCode !== existing.agentCode) {
        const err = new Error(
          `Agent Code is permanently locked and cannot be modified. (Existing: "${existing.agentCode}", Attempted: "${formattedCode}")`
        );
        err.statusCode = 400;
        err.code = 'AGENT_CODE_IMMUTABLE';
        throw err;
      }
    } else {
      const existingCode = await Agent.findOne({
        companyId,
        agentCode: formattedCode,
      });
      if (existingCode) {
        const err = new Error(`Agent code "${formattedCode}" is already assigned to another agent.`);
        err.statusCode = 409;
        err.code = 'DUPLICATE_AGENT_CODE';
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
    if (currentAgentId) {
      gstinQuery._id = { $ne: currentAgentId };
    }
    const duplicateGstin = await Agent.findOne(gstinQuery);
    if (duplicateGstin) {
      const err = new Error(`Another agent ("${duplicateGstin.agentName}" - ${duplicateGstin.agentCode}) already exists with GSTIN "${gstin}".`);
      err.statusCode = 409;
      err.code = 'DUPLICATE_GSTIN';
      throw err;
    }
  }

  // 7. Commission Configuration Validation
  if (data.commissionType === 'Percentage') {
    if (data.commissionRate !== undefined) {
      const rate = Number(data.commissionRate);
      if (isNaN(rate) || rate < 0 || rate > 100) {
        const err = new Error('Commission rate must be between 0% and 100%.');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
    }
  } else if (data.commissionType === 'Fixed') {
    if (data.fixedCommissionAmount !== undefined) {
      const amt = Number(data.fixedCommissionAmount);
      if (isNaN(amt) || amt < 0) {
        const err = new Error('Fixed commission amount must be a non-negative number.');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
    }
  }

  // 8. TDS Section 194H Validation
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
    if (data.tdsThreshold !== undefined) {
      const thresh = Number(data.tdsThreshold);
      if (isNaN(thresh) || thresh < 0) {
        const err = new Error('TDS threshold must be a non-negative number.');
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
    }
  }

  // 9. Accounting Ledger Validations
  if (data.commissionExpenseLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.commissionExpenseLedgerId)) {
      const err = new Error('Invalid format for Commission Expense Ledger ID.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }
    const ledger = await Ledger.findOne({ _id: data.commissionExpenseLedgerId, company: companyId });
    if (!ledger) {
      const err = new Error('Selected Commission Expense Ledger does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'LEDGER_NOT_FOUND';
      throw err;
    }
  }

  if (data.agentPayableLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.agentPayableLedgerId)) {
      const err = new Error('Invalid format for Agent Payable Ledger ID.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }
    const ledger = await Ledger.findOne({ _id: data.agentPayableLedgerId, company: companyId });
    if (!ledger) {
      const err = new Error('Selected Agent Payable Ledger does not exist or does not belong to this company.');
      err.statusCode = 400;
      err.code = 'LEDGER_NOT_FOUND';
      throw err;
    }
  }

  if (data.tdsPayableLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(data.tdsPayableLedgerId)) {
      const err = new Error('Invalid format for TDS Payable Ledger ID.');
      err.statusCode = 400;
      err.code = 'INVALID_LEDGER_ID';
      throw err;
    }
    const ledger = await Ledger.findOne({ _id: data.tdsPayableLedgerId, company: companyId });
    if (!ledger) {
      const err = new Error('Selected TDS Payable Ledger does not exist or does not belong to this company.');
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
 * Create a new Agent with atomic sequential code generation.
 */
export async function createAgent(companyId, data, userId = null) {
  await validateAgentData(companyId, data);

  const assignedCode = await allocateNextAgentCode(companyId);

  const safeInput = pickAllowedFields(data, AGENT_WRITABLE_FIELDS);

  const payload = {
    ...safeInput,
    companyId,
    agentCode: assignedCode,
    agentName: data.agentName.trim(),
    gstin: data.gstin ? data.gstin.trim().toUpperCase() : '',
    pan: data.pan ? data.pan.trim().toUpperCase() : (data.gstin ? data.gstin.trim().toUpperCase().substring(2, 12) : ''),
    commissionType: data.commissionType || 'Percentage',
    commissionRate: data.commissionRate !== undefined ? Number(data.commissionRate) : 2.5,
    fixedCommissionAmount: data.fixedCommissionAmount !== undefined ? Number(data.fixedCommissionAmount) : 0,
    commissionBasis: data.commissionBasis || 'Net Sales Amount',
    tdsApplicable: data.tdsApplicable !== undefined ? Boolean(data.tdsApplicable) : true,
    tdsSection: data.tdsSection ? data.tdsSection.trim() : '194H',
    tdsRate: data.tdsRate !== undefined ? Number(data.tdsRate) : 5,
    tdsThreshold: data.tdsThreshold !== undefined ? Number(data.tdsThreshold) : 15000,
    status: data.status || 'Active',
    createdBy: userId,
    updatedBy: userId,
  };

  const maxAttempts = 3;
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;
    try {
      const agent = new Agent(payload);
      const saved = await agent.save();
      return await getAgentById(companyId, saved._id);
    } catch (saveErr) {
      if (saveErr.code === 11000 && saveErr.keyPattern?.agentCode) {
        payload.agentCode = await allocateNextAgentCode(companyId);
        continue;
      }
      throw saveErr;
    }
  }

  throw new Error('Failed to allocate a unique agent code after multiple attempts. Please try again.');
}

/**
 * List agents with filtering, search, and pagination.
 */
export async function listAgents(companyId, query = {}) {
  const filter = { companyId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'all' && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const agentTypeFilter = sanitizeScalarFilter(query.agentType);
  if (agentTypeFilter && agentTypeFilter !== 'all' && agentTypeFilter !== 'All') {
    filter.agentType = agentTypeFilter;
  }

  const commissionTypeFilter = sanitizeScalarFilter(query.commissionType);
  if (commissionTypeFilter && commissionTypeFilter !== 'all' && commissionTypeFilter !== 'All') {
    filter.commissionType = commissionTypeFilter;
  }

  if (query.tdsApplicable !== undefined && query.tdsApplicable !== 'all' && query.tdsApplicable !== 'All') {
    filter.tdsApplicable = query.tdsApplicable === 'true' || query.tdsApplicable === true;
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'all' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = branchFilter;
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    filter.$or = [
      { agentName: { $regex: safeSearch, $options: 'i' } },
      { agentCode: { $regex: safeSearch, $options: 'i' } },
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

  const sortField = safeSortField(query.sortField, AGENT_SORT_FIELDS, 'createdAt');
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder, _id: sortOrder };

  const [agents, totalCount, statsAgg] = await Promise.all([
    Agent.find(filter)
      .populate('commissionExpenseLedgerId', 'name code accountType')
      .populate('agentPayableLedgerId', 'name code accountType')
      .populate('tdsPayableLedgerId', 'name code accountType')
      .populate('costCentreId', 'name code')
      .populate('branchId', 'name code city state')
      .populate('tdsConfigurationId', 'ruleName tdsNature tdsPercentage thresholdAmount')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Agent.countDocuments(filter),
    Agent.aggregate([
      { $match: { companyId: new mongoose.Types.ObjectId(companyId) } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] } },
          inactive: { $sum: { $cond: [{ $eq: ['$status', 'Inactive'] }, 1, 0] } },
          percentageCount: { $sum: { $cond: [{ $eq: ['$commissionType', 'Percentage'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const stats = statsAgg[0] || {
    total: 0,
    active: 0,
    inactive: 0,
    percentageCount: 0,
  };

  return {
    agents,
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
 * Get single agent by ID.
 */
export async function getAgentById(companyId, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid agent ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const agent = await Agent.findOne({ _id: id, companyId })
    .populate('commissionExpenseLedgerId', 'name code accountType group')
    .populate('agentPayableLedgerId', 'name code accountType group')
    .populate('tdsPayableLedgerId', 'name code accountType group')
    .populate('costCentreId', 'name code category')
    .populate('branchId', 'name code city state')
    .populate('tdsConfigurationId', 'ruleName tdsNature tdsPercentage thresholdAmount')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!agent) {
    const err = new Error('Agent / Broker not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  return agent;
}

/**
 * Update an existing Agent.
 * Permanently locks agentCode and companyId.
 */
export async function updateAgent(companyId, id, data, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid agent ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const existing = await Agent.findOne({ _id: id, companyId });
  if (!existing) {
    const err = new Error('Agent / Broker not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  await validateAgentData(companyId, data, id);

  const updateFields = pickAllowedFields(data, AGENT_WRITABLE_FIELDS);

  if (updateFields.agentName) {
    updateFields.agentName = updateFields.agentName.trim();
  }
  if (updateFields.gstin !== undefined) {
    updateFields.gstin = updateFields.gstin.trim().toUpperCase();
  }
  if (updateFields.pan !== undefined) {
    updateFields.pan = updateFields.pan.trim().toUpperCase();
  }

  updateFields.updatedBy = userId;

  const updated = await Agent.findOneAndUpdate(
    { _id: id, companyId },
    { $set: updateFields },
    { new: true, runValidators: true }
  )
    .populate('commissionExpenseLedgerId', 'name code accountType')
    .populate('agentPayableLedgerId', 'name code accountType')
    .populate('tdsPayableLedgerId', 'name code accountType')
    .populate('costCentreId', 'name code')
    .populate('branchId', 'name code city state')
    .populate('tdsConfigurationId', 'ruleName tdsNature tdsPercentage thresholdAmount')
    .lean();

  return updated;
}

/**
 * Toggle status between Active and Inactive.
 */
export async function toggleAgentStatus(companyId, id, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid agent ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const agent = await Agent.findOne({ _id: id, companyId });
  if (!agent) {
    const err = new Error('Agent / Broker not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  agent.status = agent.status === 'Active' ? 'Inactive' : 'Active';
  agent.updatedBy = userId;
  await agent.save();

  return agent;
}

/**
 * Delete an agent safely.
 */
export async function deleteAgent(companyId, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const err = new Error('Invalid agent ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }

  const agent = await Agent.findOne({ _id: id, companyId });
  if (!agent) {
    const err = new Error('Agent / Broker not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  await Agent.deleteOne({ _id: id, companyId });
  return { message: `Agent "${agent.agentName}" (${agent.agentCode}) removed successfully.` };
}

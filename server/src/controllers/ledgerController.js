import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Branch from '../models/Branch.js';
import Voucher from '../models/Voucher.js';
import AuditLog from '../models/AuditLog.js';
import { getClientIp } from '../utils/tenantScope.js';
import {
  seedCompanyPredefinedLedgers,
  seedCompanyGstLedgers,
  validateLedgerGroup,
  validateLedgerDeletion,
  calculateLedgerStats,
  buildChartOfAccountsHierarchy,
  previewImportLedgers,
  executeImportLedgers,
  getLedgerVoucherMovements,
  enrichLedgerWithBalances,
  getNextLedgerCode,
  allocateNextLedgerCode,
  resolveLedgerPrefix,
  inferPartyAccountType,
  withLedgerMasterLock,
} from '../services/ledgerService.js';
import {
  syncSequenceFloor,
  assertCodeImmutable,
} from '../services/codeGeneratorService.js';
import {
  validatePartyLedgerConflicts,
  syncLedgerToPartyMaster,
  unlinkPartyFromDeletedLedger,
} from '../services/partySyncService.js';
import { hasEffectivePermission, resolveAuthorizedBranchReadFilter } from '../utils/branchAccess.js';
import { requireMoney } from '../utils/money.js';
import { LEDGER_COA_TEXT_FIELDS, readLedgerCoaFields } from '../utils/chartOfAccounts.js';
import { cleanName, nameKey, nameMatcher, withTextFields } from '../utils/textInput.js';
import { successResponse, errorResponse } from '../utils/response.js';

const ACCOUNT_TYPES = ['General Ledger', 'Customer', 'Vendor', 'Bank', 'Cash', 'Employee', 'Other'];
const LEDGER_TEXT_FIELDS = [
  'alias', 'code', 'description', 'paymentTerms', 'hsnSacCode', 'scheduleNumber', ...LEDGER_COA_TEXT_FIELDS,
];
const MAILING_TEXT_FIELDS = [
  'name', 'contactPerson', 'address', 'addressLine2', 'country', 'state', 'city', 'pincode',
  'phone', 'mobile', 'alternateNumber', 'email', 'website',
];
const BANKING_TEXT_FIELDS = [
  'accountHolderName', 'accountNumber', 'ifscCode', 'bankName', 'branchName', 'bsrCode',
  'bankAccountType', 'chequeBookName', 'chequeFrom', 'chequeTo',
];
const TAX_TEXT_FIELDS = ['legalName', 'tradeName', 'panNumber', 'gstin', 'tdsSection', 'taxSubtype'];

function readLedgerBody(rawBody) {
  const body = withTextFields(rawBody || {}, LEDGER_TEXT_FIELDS);
  body.mailingDetails = withTextFields(body.mailingDetails, MAILING_TEXT_FIELDS);
  body.bankingDetails = withTextFields(body.bankingDetails, BANKING_TEXT_FIELDS);
  body.taxDetails = withTextFields(body.taxDetails, TAX_TEXT_FIELDS);
  return body;
}

function badRequest(message, code) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = 400;
  return err;
}

function readCreditLimitAction(value) {
  if (!['none', 'warning', 'block'].includes(value)) {
    throw badRequest('Credit limit action must be none, warning or block.', 'INVALID_CREDIT_LIMIT_ACTION');
  }
  return value;
}

function readNormalBalance(value) {
  if (!['Dr', 'Cr', '', null].includes(value)) {
    throw badRequest('Normal balance must be Dr, Cr or empty.', 'INVALID_NORMAL_BALANCE');
  }
  return value || '';
}

function readScheduleNumber(value) {
  const scheduleNumber = (value || '').replace(/\s+/g, ' ').trim();
  if (scheduleNumber.length > 50) {
    throw badRequest('Schedule number cannot exceed 50 characters.', 'INVALID_SCHEDULE_NUMBER');
  }
  return scheduleNumber;
}

const BALANCE_FIELDS = [
  'openingBalance', 'openingBalanceType', 'openingInScope', 'totalDebit', 'totalCredit',
  'closingBalance', 'closingBalanceType', 'closingSignedBalance', 'creditLimit',
];

/** Users who may only pick ledgers (no "View Ledgers" right) get the names without the amounts. */
function hideBalancesUnlessAllowed(req, ledger) {
  if (req.isSuperAdmin || hasEffectivePermission(req, 'ledgers.read')) return ledger;
  const visible = { ...ledger };
  BALANCE_FIELDS.forEach((field) => delete visible[field]);
  return visible;
}

/** Branches whose vouchers count in the balances shown to this user (same rule as the reports). */
async function getBalanceScope(req, companyId) {
  try {
    return await resolveAuthorizedBranchReadFilter(req, companyId, req.headers['x-branch-id'] || '');
  } catch {
    // A stale branch selection must not break ledger pickers; use everything the user may see.
    return resolveAuthorizedBranchReadFilter(req, companyId, '');
  }
}

async function validateCompanyBranchRef(companyId, branchId) {
  if (!branchId) return null;
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    const err = new Error('Invalid branch ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_BRANCH';
    throw err;
  }
  const branchDoc = await Branch.findOne({ _id: branchId, company: companyId }).select('_id').lean();
  if (!branchDoc) {
    const err = new Error('Selected branch does not exist for this company.');
    err.statusCode = 400;
    err.code = 'INVALID_BRANCH';
    throw err;
  }
  return branchDoc._id;
}

async function validateCompanyGroupMapping(companyId, groupMapping) {
  if (!groupMapping || typeof groupMapping !== 'object') {
    return {
      creditGroup: null,
      debitGroup: null,
      consolidationDebitGroup: null,
      consolidationCreditGroup: null,
    };
  }
  const keys = ['creditGroup', 'debitGroup', 'consolidationDebitGroup', 'consolidationCreditGroup'];
  const result = {};
  for (const key of keys) {
    const val = groupMapping[key];
    if (!val) {
      result[key] = null;
      continue;
    }
    if (!mongoose.Types.ObjectId.isValid(val)) {
      const err = new Error(`Invalid group ID format for ${key}.`);
      err.statusCode = 400;
      err.code = 'INVALID_GROUP';
      throw err;
    }
    const groupDoc = await AccountingGroup.findOne({ _id: val, company: companyId }).select('_id').lean();
    if (!groupDoc) {
      const err = new Error(`Selected ${key} does not belong to this company.`);
      err.statusCode = 400;
      err.code = 'INVALID_GROUP';
      throw err;
    }
    result[key] = groupDoc._id;
  }
  return result;
}

/**
 * List all ledgers for a company with search, group filter, nature filter, and pagination
 */
export async function listLedgers(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      search: rawSearch = '',
      groupId = '',
      nature = '',
      accountType = '',
      branch = '',
      status = '',
      isSystem,
      isActive,
      page,
      limit,
      fromDate,
      toDate,
    } = req.query;

    const search = typeof rawSearch === 'string' ? rawSearch : '';
    const balanceScope = await getBalanceScope(req, companyId);

    // Ensure predefined ledgers (Cash, P&L) and standard GST ledgers exist for this company
    const count = await Ledger.countDocuments({ company: companyId });
    if (count === 0) {
      await seedCompanyPredefinedLedgers(companyId);
    } else {
      await seedCompanyGstLedgers(companyId);
    }

    const filter = { company: companyId };

    if (search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { name: regex },
        { alias: regex },
        { code: regex },
        { 'taxDetails.panNumber': regex },
        { 'taxDetails.gstin': regex },
      ];
    }

    if (groupId && mongoose.Types.ObjectId.isValid(groupId)) {
      const childGroups = await AccountingGroup.find({ company: companyId, parent: groupId }).select('_id').lean();
      if (childGroups.length > 0) {
        const allGroupIds = [new mongoose.Types.ObjectId(groupId)];
        const queue = childGroups.map((c) => c._id);
        while (queue.length > 0) {
          const currentGid = queue.shift();
          allGroupIds.push(currentGid);
          const subChildren = await AccountingGroup.find({ company: companyId, parent: currentGid }).select('_id').lean();
          subChildren.forEach((s) => queue.push(s._id));
        }
        filter.group = { $in: allGroupIds };
      } else {
        filter.group = groupId;
      }
    }

    if (accountType && accountType !== 'All') {
      filter.accountType = accountType;
    }

    if (branch) {
      if (branch === 'none' || branch === 'null') {
        filter.branch = null;
      } else if (mongoose.Types.ObjectId.isValid(branch)) {
        filter.branch = branch;
      }
    }

    if (status) {
      if (status === 'active') filter.isActive = true;
      else if (status === 'inactive') filter.isActive = false;
    }

    if (typeof isSystem !== 'undefined') {
      filter.isSystem = isSystem === 'true';
    }

    if (typeof isActive !== 'undefined') {
      filter.isActive = isActive === 'true';
    }

    // If filtering by nature, resolve matching group IDs first
    if (nature && ['Assets', 'Liabilities', 'Income', 'Expenses'].includes(nature)) {
      const groupsWithNature = await AccountingGroup.find({
        company: companyId,
        nature,
      }).select('_id');
      const groupIds = groupsWithNature.map((g) => g._id);

      if (filter.group) {
        // Both a group and a nature were given: keep only groups that satisfy both
        const wanted = new Set((filter.group.$in || [filter.group]).map(String));
        filter.group = { $in: groupIds.filter((id) => wanted.has(String(id))) };
      } else {
        filter.group = { $in: groupIds };
      }
    }

    let query = Ledger.find(filter)
      .populate({
        path: 'group',
        select: 'name nature affectsGrossProfit isSubLedger isSystem parent',
        populate: {
          path: 'parent',
          select: 'name nature',
        },
      })
      .populate('branch', 'name code city state')
      .populate('groupMapping.creditGroup', 'name code')
      .populate('groupMapping.debitGroup', 'name code')
      .populate('groupMapping.consolidationDebitGroup', 'name code')
      .populate('groupMapping.consolidationCreditGroup', 'name code')
      .sort({ name: 1 })
      .collation({ locale: 'en', strength: 2 });

    const total = await Ledger.countDocuments(filter);

    let ledgers;
    if (page && limit) {
      const p = Math.max(1, parseInt(page, 10) || 1);
      const l = Math.max(1, Math.min(1000, parseInt(limit, 10) || 50));
      ledgers = await query.skip((p - 1) * l).limit(l);
    } else {
      ledgers = await query;
    }

    const movements = await getLedgerVoucherMovements(companyId, { fromDate, toDate, branchFilter: balanceScope });
    const enrichedLedgers = ledgers.map((l) =>
      hideBalancesUnlessAllowed(req, enrichLedgerWithBalances(l, movements, balanceScope))
    );
    const stats = hasEffectivePermission(req, 'ledgers.read')
      ? await calculateLedgerStats(companyId, movements, balanceScope)
      : null;

    return successResponse(res, {
      ledgers: enrichedLedgers,
      total,
      stats,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single ledger by ID with populated group lineage
 */
export async function getLedger(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid ledger ID format.', 'INVALID_LEDGER_ID', 400);
    }

    const ledger = await Ledger.findOne({ _id: id, company: companyId })
      .populate({
        path: 'group',
        select: 'name alias code nature affectsGrossProfit isSubLedger isSystem parent',
        populate: {
          path: 'parent',
          select: 'name nature',
        },
      })
      .populate('branch', 'name code city state')
      .populate('groupMapping.creditGroup', 'name code')
      .populate('groupMapping.debitGroup', 'name code')
      .populate('groupMapping.consolidationDebitGroup', 'name code')
      .populate('groupMapping.consolidationCreditGroup', 'name code');

    if (!ledger) {
      return errorResponse(res, 'Ledger not found.', 'NOT_FOUND', 404);
    }

    const balanceScope = await getBalanceScope(req, companyId);
    const movements = await getLedgerVoucherMovements(companyId, { ledgerIds: [id], branchFilter: balanceScope });
    const enriched = enrichLedgerWithBalances(ledger, movements, balanceScope);

    return successResponse(res, { ledger: hideBalancesUnlessAllowed(req, enriched) });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new ledger
 */
export async function createLedger(req, res, next) {
  return withLedgerMasterLock(req.params.companyId, () => createLedgerLocked(req, res, next));
}

async function createLedgerLocked(req, res, next) {
  try {
    const { companyId } = req.params;
    const body = readLedgerBody(req.body);
    const {
      name: rawName,
      alias,
      code,
      accountType = 'General Ledger',
      branch,
      paymentTerms,
      groupMapping,
      group: groupId,
      openingBalance = 0,
      openingBalanceType = 'Dr',
      description,
      mailingDetails,
      bankingDetails,
      taxDetails,
      maintainBalancesBillByBill,
      defaultCreditPeriod,
      costCentresApplicable,
      isActive = true,
    } = body;

    const name = cleanName(rawName, 'Ledger name');
    if (!name) {
      return errorResponse(res, 'Ledger name is required.', 'NAME_REQUIRED', 400);
    }

    if (!groupId) {
      return errorResponse(res, 'Accounting group reference is required.', 'GROUP_REQUIRED', 400);
    }

    // Ensure predefined ledgers (Cash, P&L) exist for this company
    const count = await Ledger.countDocuments({ company: companyId, isSystem: true });
    if (count === 0) {
      await seedCompanyPredefinedLedgers(companyId);
    }

    // Duplicate name check within company (case-insensitive)
    const existing = await Ledger.findOne({
      company: companyId,
      name: { $regex: nameMatcher(name) },
    });
    if (existing) {
      return errorResponse(
        res,
        `A ledger named "${name.trim()}" already exists in this company.`,
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }

    // Validate that group belongs to the company
    const groupDoc = await validateLedgerGroup(companyId, groupId);

    const numBalance = requireMoney(openingBalance, 'Opening balance');
    const creditLimit = requireMoney(body.creditLimit, 'Credit limit');

    if (!['Dr', 'Cr'].includes(openingBalanceType)) {
      return errorResponse(res, 'Opening balance type must be either "Dr" or "Cr".', 'INVALID_BALANCE_TYPE', 400);
    }

    let normalizedAccountType = ACCOUNT_TYPES.includes(accountType) ? accountType : 'General Ledger';
    if (normalizedAccountType === 'General Ledger') {
      normalizedAccountType = (await inferPartyAccountType(companyId, groupDoc)) || normalizedAccountType;
    }

    let finalCode = (code || '').trim().toUpperCase();
    const shouldAutoGenerate = Boolean(req.body.autoGenerateCode) || !finalCode;
    if (shouldAutoGenerate) {
      finalCode = await allocateNextLedgerCode(companyId, normalizedAccountType);
    } else {
      const existingCode = await Ledger.findOne({ company: companyId, code: finalCode })
        .collation({ locale: 'en', strength: 2 })
        .select('_id name')
        .lean();
      if (existingCode) {
        return errorResponse(
          res,
          `Account code "${finalCode}" already exists in this company.`,
          'DUPLICATE_LEDGER_CODE',
          400
        );
      }
      await syncSequenceFloor({
        companyId,
        branchId: null,
        entityType: `Ledger:${resolveLedgerPrefix(normalizedAccountType)}`,
        entityPrefix: resolveLedgerPrefix(normalizedAccountType),
        codeValue: finalCode,
      });
    }

    await validatePartyLedgerConflicts(companyId, {
      accountType: normalizedAccountType,
      gstin: taxDetails?.gstin,
    });

    const validatedBranchId = await validateCompanyBranchRef(companyId, branch);
    const validatedGroupMapping = await validateCompanyGroupMapping(companyId, groupMapping);

    const ledger = await Ledger.create({
      company: companyId,
      name: name.trim(),
      alias: (alias || '').trim(),
      code: finalCode,
      accountType: normalizedAccountType,
      branch: validatedBranchId,
      paymentTerms: (paymentTerms || '').trim(),
      groupMapping: validatedGroupMapping,
      group: groupDoc._id,
      openingBalance: numBalance,
      openingBalanceType,
      normalBalance: readNormalBalance(body.normalBalance ?? ''),
      scheduleNumber: readScheduleNumber(body.scheduleNumber),
      ...readLedgerCoaFields(body),
      description: (description || '').trim(),
      mailingDetails: {
        name: mailingDetails?.name?.trim() || name.trim(),
        contactPerson: mailingDetails?.contactPerson?.trim() || '',
        address: mailingDetails?.address?.trim() || '',
        addressLine2: mailingDetails?.addressLine2?.trim() || '',
        country: mailingDetails?.country?.trim() || 'India',
        state: mailingDetails?.state?.trim() || '',
        city: mailingDetails?.city?.trim() || '',
        pincode: mailingDetails?.pincode?.trim() || '',
        phone: mailingDetails?.phone?.trim() || '',
        mobile: mailingDetails?.mobile?.trim() || '',
        alternateNumber: mailingDetails?.alternateNumber?.trim() || '',
        email: mailingDetails?.email?.trim()?.toLowerCase() || '',
        website: mailingDetails?.website?.trim() || '',
      },
      bankingDetails: {
        accountHolderName: bankingDetails?.accountHolderName?.trim() || '',
        accountNumber: bankingDetails?.accountNumber?.trim() || '',
        ifscCode: bankingDetails?.ifscCode?.trim()?.toUpperCase() || '',
        bankName: bankingDetails?.bankName?.trim() || '',
        branchName: bankingDetails?.branchName?.trim() || '',
        bsrCode: bankingDetails?.bsrCode?.trim() || '',
        bankAccountType: bankingDetails?.bankAccountType || '',
        enableChequePrinting: Boolean(bankingDetails?.enableChequePrinting),
        chequeBookName: bankingDetails?.chequeBookName?.trim() || '',
        chequeFrom: bankingDetails?.chequeFrom?.trim() || '',
        chequeTo: bankingDetails?.chequeTo?.trim() || '',
      },
      taxDetails: {
        legalName: taxDetails?.legalName?.trim() || '',
        tradeName: taxDetails?.tradeName?.trim() || '',
        panNumber: taxDetails?.panNumber?.trim()?.toUpperCase() || '',
        gstin: taxDetails?.gstin?.trim()?.toUpperCase() || '',
        gstRegistrationType: taxDetails?.gstRegistrationType || 'Unregistered',
        isTdsApplicable: Boolean(taxDetails?.isTdsApplicable),
        tdsSection: taxDetails?.tdsSection?.trim() || '',
        taxType: taxDetails?.taxType || 'Not Applicable',
        taxSubtype: taxDetails?.taxSubtype?.trim() || '',
        taxRate: Math.max(0, Number(taxDetails?.taxRate) || 0),
        roundingMethod: taxDetails?.roundingMethod || 'Not Applicable',
        roundingLimit: Number(taxDetails?.roundingLimit) || 1,
      },
      maintainBalancesBillByBill: Boolean(maintainBalancesBillByBill),
      defaultCreditPeriod: Math.max(0, parseInt(defaultCreditPeriod, 10) || 0),
      creditLimit,
      ...(body.creditLimitAction ? { creditLimitAction: readCreditLimitAction(body.creditLimitAction) } : {}),
      ...(typeof body.allowCreditOverride === 'boolean' ? { allowCreditOverride: body.allowCreditOverride } : {}),
      costCentresApplicable: Boolean(costCentresApplicable),
      hsnSacCode: (body.hsnSacCode || '').trim(),
      isSystem: false,
      isActive: Boolean(isActive),
    });

    let syncResult = null;
    try {
      syncResult = await syncLedgerToPartyMaster(ledger, {
        userId: req.user?._id || null,
      });
    } catch (syncError) {
      await Ledger.deleteOne({ _id: ledger._id });
      throw syncError;
    }

    const populated = await Ledger.findById(ledger._id)
      .populate({
        path: 'group',
        select: 'name nature affectsGrossProfit isSubLedger',
      })
      .populate('branch', 'name code city state')
      .populate('groupMapping.creditGroup', 'name code')
      .populate('groupMapping.debitGroup', 'name code')
      .populate('groupMapping.consolidationDebitGroup', 'name code')
      .populate('groupMapping.consolidationCreditGroup', 'name code');

    return successResponse(res, { ledger: populated, syncedParty: syncResult }, 201);
  } catch (error) {
    if (error.code === 11000) {
      if (error.keyPattern?.code || String(error.message || '').includes('code_1')) {
        return errorResponse(
          res,
          `Account code "${req.body.code || ''}" already exists in this company.`,
          'DUPLICATE_LEDGER_CODE',
          400
        );
      }
      return errorResponse(
        res,
        `A ledger named "${req.body.name}" already exists in this company.`,
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }
    next(error);
  }
}

/**
 * Bulk create multiple ledgers
 */
export async function createMultipleLedgers(req, res, next) {
  return withLedgerMasterLock(req.params.companyId, () => createMultipleLedgersLocked(req, res, next));
}

async function createMultipleLedgersLocked(req, res, next) {
  try {
    const { companyId } = req.params;
    const { ledgers } = req.body;

    if (!Array.isArray(ledgers) || ledgers.length === 0) {
      return errorResponse(res, 'An array of ledgers is required for bulk creation.', 'INVALID_PAYLOAD', 400);
    }

    if (ledgers.length > 100) {
      return errorResponse(res, 'Cannot create more than 100 ledgers in a single batch.', 'BATCH_TOO_LARGE', 400);
    }

    // Check for in-payload duplicate names
    const seenNames = new Set();
    for (const item of ledgers) {
      const trimmed = nameKey(cleanName(item?.name, 'Ledger name'));
      if (!trimmed) {
        return errorResponse(res, 'All ledgers in the batch must have a valid name.', 'NAME_REQUIRED', 400);
      }
      if (seenNames.has(trimmed)) {
        return errorResponse(
          res,
          `Duplicate ledger name "${item.name}" found in bulk creation payload.`,
          'DUPLICATE_IN_PAYLOAD',
          400
        );
      }
      seenNames.add(trimmed);
    }

    // Check every row before anything is saved, so a bad row never leaves half a batch behind
    const prepared = [];
    const seenCodes = new Set();
    for (const rawItem of ledgers) {
      const item = withTextFields(rawItem, ['alias', 'code']);
      const name = cleanName(item.name);
      if (!item.group) {
        return errorResponse(res, `Ledger "${name}" is missing an Accounting Group.`, 'GROUP_REQUIRED', 400);
      }
      const groupDoc = await validateLedgerGroup(companyId, item.group);

      if (await Ledger.exists({ company: companyId, name: { $regex: nameMatcher(name) } })) {
        return errorResponse(
          res,
          `A ledger named "${name}" already exists in this company. No ledgers were created.`,
          'DUPLICATE_LEDGER_NAME',
          400
        );
      }

      if (item.openingBalanceType && !['Dr', 'Cr'].includes(item.openingBalanceType)) {
        return errorResponse(res, `"${name}": opening balance type must be Dr or Cr.`, 'INVALID_BALANCE_TYPE', 400);
      }

      let accountType = ACCOUNT_TYPES.includes(item.accountType) ? item.accountType : 'General Ledger';
      if (accountType === 'General Ledger') {
        accountType = (await inferPartyAccountType(companyId, groupDoc)) || accountType;
      }

      const code = item.autoGenerateCode ? '' : (item.code || '').trim().toUpperCase();
      if (code) {
        const codeTaken = seenCodes.has(code) || (await Ledger.findOne({ company: companyId, code })
          .collation({ locale: 'en', strength: 2 })
          .select('_id')
          .lean());
        if (codeTaken) {
          return errorResponse(res, `Account code "${code}" is already in use. No ledgers were created.`, 'DUPLICATE_LEDGER_CODE', 400);
        }
        seenCodes.add(code);
      }

      prepared.push({
        company: companyId,
        name,
        alias: (item.alias || '').trim(),
        code,
        accountType,
        group: groupDoc._id,
        openingBalance: requireMoney(item.openingBalance, `"${name}": opening balance`),
        openingBalanceType: item.openingBalanceType || 'Dr',
        isSystem: false,
        maintainBalancesBillByBill: Boolean(item.maintainBalancesBillByBill),
        defaultCreditPeriod: Math.max(0, parseInt(item.defaultCreditPeriod, 10) || 0),
        costCentresApplicable: Boolean(item.costCentresApplicable),
      });
    }

    const createdDocs = [];
    try {
      for (const data of prepared) {
        const created = await Ledger.create({
          ...data,
          code: data.code || (await allocateNextLedgerCode(companyId, data.accountType)),
        });
        createdDocs.push(created);
        if (['Customer', 'Vendor'].includes(created.accountType)) {
          await syncLedgerToPartyMaster(created, { userId: req.user?._id || null });
        }
      }
    } catch (createError) {
      // Undo only the ledgers this request has just added
      for (const doc of createdDocs) {
        await Ledger.deleteOne({ _id: doc._id, company: companyId });
        await unlinkPartyFromDeletedLedger(companyId, doc._id, req.user?._id || null);
      }
      throw createError;
    }

    return successResponse(
      res,
      { count: createdDocs.length, ledgers: createdDocs },
      201
    );
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(
        res,
        'One or more ledger names already exist in this company.',
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }
    next(error);
  }
}

/**
 * Update (Alter) an existing ledger
 */
export async function updateLedger(req, res, next) {
  return withLedgerMasterLock(req.params.companyId, () => updateLedgerLocked(req, res, next));
}

async function updateLedgerLocked(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const body = readLedgerBody(req.body);
    const {
      name: rawName,
      alias,
      code,
      accountType,
      branch,
      paymentTerms,
      groupMapping,
      group: groupId,
      openingBalance,
      openingBalanceType,
      description,
      mailingDetails,
      bankingDetails,
      taxDetails,
      maintainBalancesBillByBill,
      defaultCreditPeriod,
      costCentresApplicable,
      isActive,
    } = body;
    const name = cleanName(rawName, 'Ledger name');
    const warnings = [];

    if (rawName !== undefined && !name) {
      return errorResponse(res, 'Ledger name is required.', 'NAME_REQUIRED', 400);
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid ledger ID format.', 'INVALID_LEDGER_ID', 400);
    }

    const ledger = await Ledger.findOne({ _id: id, company: companyId });
    if (!ledger) {
      return errorResponse(res, 'Ledger not found.', 'NOT_FOUND', 404);
    }

    const previousAccountType = ledger.accountType;

    // Critical default account protection: preserve core name, accounting group, and active availability
    if (ledger.isSystem && name && nameKey(name) !== nameKey(ledger.name)) {
      return errorResponse(
        res,
        `Cannot rename default account "${ledger.name}". Core default accounts are required for statutory accounting integrity.`,
        'CANNOT_RENAME_SYSTEM_LEDGER',
        403
      );
    }

    if (ledger.isSystem && groupId && groupId.toString() !== ledger.group.toString()) {
      return errorResponse(
        res,
        `Cannot change the accounting group of default account "${ledger.name}".`,
        'CANNOT_CHANGE_DEFAULT_GROUP',
        403
      );
    }

    if (ledger.isSystem && accountType && accountType !== ledger.accountType) {
      return errorResponse(
        res,
        `Cannot change the account type of default account "${ledger.name}".`,
        'CANNOT_CHANGE_DEFAULT_ACCOUNT_TYPE',
        403
      );
    }

    if (ledger.isSystem && typeof isActive !== 'undefined' && !Boolean(isActive)) {
      return errorResponse(
        res,
        `Default account "${ledger.name}" cannot be deactivated.`,
        'CANNOT_DEACTIVATE_DEFAULT_LEDGER',
        400
      );
    }

    if (name) {
      const trimmedName = name;
      if (nameKey(trimmedName) !== nameKey(ledger.name)) {
        const dup = await Ledger.findOne({
          company: companyId,
          _id: { $ne: ledger._id },
          name: { $regex: nameMatcher(trimmedName) },
        });
        if (dup) {
          return errorResponse(
            res,
            `A ledger named "${trimmedName}" already exists in this company.`,
            'DUPLICATE_LEDGER_NAME',
            400
          );
        }
      }
      ledger.name = trimmedName;
    }

    if (typeof alias !== 'undefined') ledger.alias = alias.trim();
    if (typeof code !== 'undefined') {
      if (ledger.code) {
        assertCodeImmutable(ledger.code, code, 'Ledger');
      } else if (code.trim()) {
        const cleanCode = code.trim().toUpperCase();
        const existingCode = await Ledger.findOne({
          company: companyId,
          _id: { $ne: ledger._id },
          code: cleanCode,
        })
          .collation({ locale: 'en', strength: 2 })
          .select('_id')
          .lean();
        if (existingCode) {
          return errorResponse(
            res,
            `Account code "${cleanCode}" already exists in this company.`,
            'DUPLICATE_LEDGER_CODE',
            400
          );
        }
        ledger.code = cleanCode;
      }
    }
    if (typeof description !== 'undefined') ledger.description = description.trim();
    if (typeof paymentTerms !== 'undefined') ledger.paymentTerms = paymentTerms.trim();

    if (accountType && ACCOUNT_TYPES.includes(accountType)) {
      ledger.accountType = accountType;
    }

    if (typeof branch !== 'undefined') {
      ledger.branch = await validateCompanyBranchRef(companyId, branch);
    }

    if (groupMapping) {
      ledger.groupMapping = await validateCompanyGroupMapping(companyId, groupMapping);
    }

    // Group alteration
    if (groupId && groupId.toString() !== ledger.group.toString()) {
      const groupDoc = await validateLedgerGroup(companyId, groupId);
      const previousGroup = await AccountingGroup.findOne({ _id: ledger.group, company: companyId })
        .select('name nature')
        .lean();
      if (previousGroup && previousGroup.nature !== groupDoc.nature) {
        const used = await Voucher.findOne({ company: companyId, status: 'posted', 'entries.ledger': ledger._id })
          .select('_id')
          .lean();
        if (used) {
          warnings.push(
            `"${ledger.name}" moved from ${previousGroup.nature} to ${groupDoc.nature}. Its earlier vouchers will now appear under ${groupDoc.nature} in every report, including past periods.`
          );
        }
      }
      ledger.group = groupDoc._id;
      if (ledger.accountType === 'General Ledger') {
        ledger.accountType = (await inferPartyAccountType(companyId, groupDoc)) || ledger.accountType;
      }
    }

    // Opening balance updates
    if (typeof openingBalance !== 'undefined') {
      ledger.openingBalance = requireMoney(openingBalance, 'Opening balance');
    }

    if (openingBalanceType) {
      if (!['Dr', 'Cr'].includes(openingBalanceType)) {
        return errorResponse(res, 'Opening balance type must be either "Dr" or "Cr".', 'INVALID_BALANCE_TYPE', 400);
      }
      ledger.openingBalanceType = openingBalanceType;
    }

    if (typeof body.normalBalance !== 'undefined') {
      ledger.normalBalance = readNormalBalance(body.normalBalance);
    }
    if (typeof body.scheduleNumber !== 'undefined') {
      ledger.scheduleNumber = readScheduleNumber(body.scheduleNumber);
    }
    Object.assign(ledger, readLedgerCoaFields(body));

    // Mailing details
    if (mailingDetails) {
      ledger.mailingDetails = {
        name: typeof mailingDetails.name !== 'undefined' ? mailingDetails.name.trim() : ledger.mailingDetails?.name || '',
        contactPerson: typeof mailingDetails.contactPerson !== 'undefined' ? mailingDetails.contactPerson.trim() : ledger.mailingDetails?.contactPerson || '',
        address: typeof mailingDetails.address !== 'undefined' ? mailingDetails.address.trim() : ledger.mailingDetails?.address || '',
        addressLine2: typeof mailingDetails.addressLine2 !== 'undefined' ? mailingDetails.addressLine2.trim() : ledger.mailingDetails?.addressLine2 || '',
        country: typeof mailingDetails.country !== 'undefined' ? mailingDetails.country.trim() : ledger.mailingDetails?.country || 'India',
        state: typeof mailingDetails.state !== 'undefined' ? mailingDetails.state.trim() : ledger.mailingDetails?.state || '',
        city: typeof mailingDetails.city !== 'undefined' ? mailingDetails.city.trim() : ledger.mailingDetails?.city || '',
        pincode: typeof mailingDetails.pincode !== 'undefined' ? mailingDetails.pincode.trim() : ledger.mailingDetails?.pincode || '',
        phone: typeof mailingDetails.phone !== 'undefined' ? mailingDetails.phone.trim() : ledger.mailingDetails?.phone || '',
        mobile: typeof mailingDetails.mobile !== 'undefined' ? mailingDetails.mobile.trim() : ledger.mailingDetails?.mobile || '',
        alternateNumber: typeof mailingDetails.alternateNumber !== 'undefined' ? mailingDetails.alternateNumber.trim() : ledger.mailingDetails?.alternateNumber || '',
        email: typeof mailingDetails.email !== 'undefined' ? mailingDetails.email.trim().toLowerCase() : ledger.mailingDetails?.email || '',
        website: typeof mailingDetails.website !== 'undefined' ? mailingDetails.website.trim() : ledger.mailingDetails?.website || '',
      };
    }

    // Banking details
    if (bankingDetails) {
      ledger.bankingDetails = {
        accountHolderName: typeof bankingDetails.accountHolderName !== 'undefined' ? bankingDetails.accountHolderName.trim() : ledger.bankingDetails?.accountHolderName || '',
        accountNumber: typeof bankingDetails.accountNumber !== 'undefined' ? bankingDetails.accountNumber.trim() : ledger.bankingDetails?.accountNumber || '',
        ifscCode: typeof bankingDetails.ifscCode !== 'undefined' ? bankingDetails.ifscCode.trim().toUpperCase() : ledger.bankingDetails?.ifscCode || '',
        bankName: typeof bankingDetails.bankName !== 'undefined' ? bankingDetails.bankName.trim() : ledger.bankingDetails?.bankName || '',
        branchName: typeof bankingDetails.branchName !== 'undefined' ? bankingDetails.branchName.trim() : ledger.bankingDetails?.branchName || '',
        bsrCode: typeof bankingDetails.bsrCode !== 'undefined' ? bankingDetails.bsrCode.trim() : ledger.bankingDetails?.bsrCode || '',
        bankAccountType: typeof bankingDetails.bankAccountType !== 'undefined' ? bankingDetails.bankAccountType : ledger.bankingDetails?.bankAccountType || '',
        enableChequePrinting: typeof bankingDetails.enableChequePrinting !== 'undefined' ? Boolean(bankingDetails.enableChequePrinting) : ledger.bankingDetails?.enableChequePrinting || false,
        chequeBookName: typeof bankingDetails.chequeBookName !== 'undefined' ? bankingDetails.chequeBookName.trim() : ledger.bankingDetails?.chequeBookName || '',
        chequeFrom: typeof bankingDetails.chequeFrom !== 'undefined' ? bankingDetails.chequeFrom.trim() : ledger.bankingDetails?.chequeFrom || '',
        chequeTo: typeof bankingDetails.chequeTo !== 'undefined' ? bankingDetails.chequeTo.trim() : ledger.bankingDetails?.chequeTo || '',
      };
    }

    // Tax details
    if (taxDetails) {
      ledger.taxDetails = {
        legalName: typeof taxDetails.legalName !== 'undefined' ? taxDetails.legalName.trim() : ledger.taxDetails?.legalName || '',
        tradeName: typeof taxDetails.tradeName !== 'undefined' ? taxDetails.tradeName.trim() : ledger.taxDetails?.tradeName || '',
        panNumber: typeof taxDetails.panNumber !== 'undefined' ? taxDetails.panNumber.trim().toUpperCase() : ledger.taxDetails?.panNumber || '',
        gstin: typeof taxDetails.gstin !== 'undefined' ? taxDetails.gstin.trim().toUpperCase() : ledger.taxDetails?.gstin || '',
        gstRegistrationType: taxDetails.gstRegistrationType || ledger.taxDetails?.gstRegistrationType || 'Unregistered',
        isTdsApplicable: typeof taxDetails.isTdsApplicable !== 'undefined' ? Boolean(taxDetails.isTdsApplicable) : ledger.taxDetails?.isTdsApplicable || false,
        tdsSection: typeof taxDetails.tdsSection !== 'undefined' ? taxDetails.tdsSection.trim() : ledger.taxDetails?.tdsSection || '',
        taxType: taxDetails.taxType || ledger.taxDetails?.taxType || 'Not Applicable',
        taxSubtype: typeof taxDetails.taxSubtype !== 'undefined' ? taxDetails.taxSubtype.trim() : ledger.taxDetails?.taxSubtype || '',
        taxRate: typeof taxDetails.taxRate !== 'undefined' ? Math.max(0, Number(taxDetails.taxRate) || 0) : ledger.taxDetails?.taxRate || 0,
        roundingMethod: taxDetails.roundingMethod || ledger.taxDetails?.roundingMethod || 'Not Applicable',
        roundingLimit: typeof taxDetails.roundingLimit !== 'undefined' ? Number(taxDetails.roundingLimit) || 1 : ledger.taxDetails?.roundingLimit || 1,
      };
    }

    if (typeof maintainBalancesBillByBill !== 'undefined') {
      ledger.maintainBalancesBillByBill = Boolean(maintainBalancesBillByBill);
    }

    if (typeof defaultCreditPeriod !== 'undefined') {
      ledger.defaultCreditPeriod = Math.max(0, parseInt(defaultCreditPeriod, 10) || 0);
    }

    if (typeof body.creditLimit !== 'undefined') {
      ledger.creditLimit = requireMoney(body.creditLimit, 'Credit limit');
    }

    if (body.creditLimitAction) {
      ledger.creditLimitAction = readCreditLimitAction(body.creditLimitAction);
    }

    if (typeof body.allowCreditOverride === 'boolean') {
      ledger.allowCreditOverride = body.allowCreditOverride;
    }

    if (typeof costCentresApplicable !== 'undefined') {
      ledger.costCentresApplicable = Boolean(costCentresApplicable);
    }

    if (typeof body.hsnSacCode !== 'undefined') {
      ledger.hsnSacCode = body.hsnSacCode.trim();
    }

    if (typeof isActive !== 'undefined') {
      ledger.isActive = Boolean(isActive);
    }

    await validatePartyLedgerConflicts(companyId, {
      accountType: ledger.accountType,
      gstin: ledger.taxDetails?.gstin,
      excludeLedgerId: ledger._id,
    });

    await ledger.save();

    const syncResult = await syncLedgerToPartyMaster(ledger, {
      previousAccountType,
      userId: req.user?._id || null,
    });

    const updated = await Ledger.findById(ledger._id)
      .populate({
        path: 'group',
        select: 'name nature affectsGrossProfit isSubLedger',
      })
      .populate('branch', 'name code city state')
      .populate('groupMapping.creditGroup', 'name code')
      .populate('groupMapping.debitGroup', 'name code')
      .populate('groupMapping.consolidationDebitGroup', 'name code')
      .populate('groupMapping.consolidationCreditGroup', 'name code');

    return successResponse(res, { ledger: updated, syncedParty: syncResult, warnings });
  } catch (error) {
    if (error.code === 11000) {
      if (error.keyPattern?.code || String(error.message || '').includes('code_1')) {
        return errorResponse(
          res,
          `Account code "${req.body.code || ''}" already exists in this company.`,
          'DUPLICATE_LEDGER_CODE',
          400
        );
      }
      return errorResponse(
        res,
        `A ledger named "${req.body.name}" already exists in this company.`,
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }
    next(error);
  }
}

/**
 * Get next sequential ledger code for a company
 */
export async function getNextCode(req, res, next) {
  try {
    const { companyId } = req.params;
    const { accountType = 'General Ledger' } = req.query;
    const nextCode = await getNextLedgerCode(companyId, accountType);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a custom ledger safely
 */
export async function deleteLedger(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid ledger ID format.', 'INVALID_LEDGER_ID', 400);
    }

    // Validate safe deletion (checks system status and transaction references)
    const ledger = await validateLedgerDeletion(companyId, id);

    await Ledger.deleteOne({ _id: id, company: companyId });
    await unlinkPartyFromDeletedLedger(companyId, id, req.user?._id || null);

    try {
      await AuditLog.create({
        company: companyId,
        performedBy: req.user?._id || null,
        action: 'LEDGER_DELETED',
        targetType: 'Ledger',
        targetId: ledger._id || id,
        targetName: ledger.name,
        ipAddress: getClientIp(req),
        details: { code: ledger.code, accountType: ledger.accountType },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on ledger delete:', auditErr.message);
    }

    return successResponse(res, { deletedId: id, name: ledger.name });
  } catch (error) {
    next(error);
  }
}

/**
 * Get summary KPI stats for company ledgers
 */
export async function getLedgerStats(req, res, next) {
  try {
    const { companyId } = req.params;
    const balanceScope = await getBalanceScope(req, companyId);
    const stats = await calculateLedgerStats(companyId, null, balanceScope);
    return successResponse(res, { stats });
  } catch (error) {
    next(error);
  }
}

/**
 * Get complete Chart of Accounts hierarchical tree (Groups with nested child Ledgers)
 */
export async function getChartOfAccounts(req, res, next) {
  try {
    const { companyId } = req.params;
    const hierarchy = await buildChartOfAccountsHierarchy(companyId, await getBalanceScope(req, companyId));
    return successResponse(res, hierarchy);
  } catch (error) {
    next(error);
  }
}

/**
 * Preview and validate uploaded ledger accounts for import
 */
export async function previewImport(req, res, next) {
  try {
    const { companyId } = req.params;
    const { rows } = req.body;

    if (!Array.isArray(rows) || rows.length === 0) {
      return errorResponse(res, 'An array of rows is required for import preview.', 'EMPTY_PAYLOAD', 400);
    }

    const preview = await previewImportLedgers(companyId, rows);
    return successResponse(res, preview);
  } catch (error) {
    next(error);
  }
}

/**
 * Execute import of ledgers into the company database
 */
export async function executeImport(req, res, next) {
  try {
    const { companyId } = req.params;
    const { previewResult, options } = req.body;

    if (!previewResult || !Array.isArray(previewResult.rows)) {
      return errorResponse(res, 'Valid preview result with rows is required for import.', 'INVALID_PAYLOAD', 400);
    }

    const result = await withLedgerMasterLock(companyId, () =>
      executeImportLedgers(companyId, previewResult, { ...(options || {}), userId: req.user?._id || null })
    );
    return successResponse(res, result);
  } catch (error) {
    next(error);
  }
}

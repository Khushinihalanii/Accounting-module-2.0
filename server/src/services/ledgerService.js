import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Transaction from '../models/Transaction.js';
import Voucher from '../models/Voucher.js';
import ReceivableInvoice from '../models/ReceivableInvoice.js';
import VendorBill from '../models/VendorBill.js';
import Company from '../models/Company.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import {
  previewNextCode,
  allocateNextCode,
} from './codeGeneratorService.js';
import { syncLedgerToPartyMaster } from './partySyncService.js';
import { parseDateBounds } from './dayBookService.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';
import { MAX_MONEY, parseMoney, roundMoney } from '../utils/money.js';
import { cleanName, nameKey } from '../utils/textInput.js';
import { withKeyedLock } from '../utils/keyedLock.js';

/** Ledger names, codes and party links are checked and saved one request at a time per company. */
export function withLedgerMasterLock(companyId, work) {
  return withKeyedLock(`ledger-master:${companyId}`, work);
}

/**
 * Ledgers under Sundry Debtors are customers and ledgers under Sundry Creditors are vendors,
 * at any depth. Returns null for every other group.
 */
export async function inferPartyAccountType(companyId, group) {
  let current = group;
  for (let depth = 0; current && depth < 20; depth++) {
    const name = nameKey(current.name);
    if (name === 'sundry debtors') return 'Customer';
    if (name === 'sundry creditors') return 'Vendor';
    if (!current.parent) return null;
    current = await AccountingGroup.findOne({ _id: current.parent._id || current.parent, company: companyId })
      .select('name parent')
      .lean();
  }
  return null;
}

/** True when a ledger is a customer (or vendor) account: by its account type, or by its group. */
export async function isLedgerOfPartyType(companyId, ledger, partyType) {
  if (!ledger || ledger.isSystem) return false;
  if (ledger.accountType === partyType) return true;
  if (ledger.accountType && ledger.accountType !== 'General Ledger') return false;
  const group = await AccountingGroup.findOne({ _id: ledger.group?._id || ledger.group, company: companyId })
    .select('name parent')
    .lean();
  return (await inferPartyAccountType(companyId, group)) === partyType;
}

/**
 * Auto-initialize the 2 predefined system ledgers mandated by Tally.ERP 9:
 * 1. "Cash" under group "Cash-in-Hand" (Assets nature, default Dr)
 * 2. "Profit & Loss A/c" under group "Capital Account" (or Primary, Liabilities nature, default Cr)
 */
export async function seedCompanyPredefinedLedgers(companyId) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    throw new Error('Invalid company ID provided for ledger initialization');
  }

  // Ensure predefined accounting groups exist first
  await seedCompanyPredefinedGroups(companyId);

  // Look up target groups
  const [cashGroup, capitalGroup] = await Promise.all([
    AccountingGroup.findOne({
      company: companyId,
      name: 'Cash-in-Hand',
    }).collation({ locale: 'en', strength: 2 }),
    AccountingGroup.findOne({
      company: companyId,
      name: 'Capital Account',
    }).collation({ locale: 'en', strength: 2 }),
  ]);

  if (!cashGroup) {
    throw new Error('Failed to locate "Cash-in-Hand" accounting group for company.');
  }

  const predefinedLedgers = [
    {
      name: 'Cash',
      alias: 'Cash A/c',
      code: 'CASH',
      group: cashGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
      isSystem: true,
      description: 'Default system cash account for liquid transactions',
    },
    {
      name: 'Profit & Loss A/c',
      alias: 'P&L A/c',
      code: 'PL',
      group: capitalGroup ? capitalGroup._id : cashGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      isSystem: true,
      description: 'Default system ledger holding accumulated net profits or losses',
    },
  ];

  for (const item of predefinedLedgers) {
    const existing = await Ledger.findOne({
      company: companyId,
      name: item.name,
    }).collation({ locale: 'en', strength: 2 });

    if (!existing) {
      await Ledger.create({
        company: companyId,
        ...item,
      });
    }
  }

  // Also ensure standard GST tax ledgers under Duties & Taxes
  await seedCompanyGstLedgers(companyId);

  return true;
}

/**
 * Auto-initialize standard GST tax ledgers under "Duties & Taxes" if not already present:
 * - Input CGST, Input SGST, Input IGST (Dr nature for purchases/expenses)
 * - Output CGST, Output SGST, Output IGST (Cr nature for sales/incomes)
 */
export async function seedCompanyGstLedgers(companyId) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    return false;
  }

  const dutiesGroup = await AccountingGroup.findOne({
    company: companyId,
    name: 'Duties & Taxes',
  }).collation({ locale: 'en', strength: 2 });

  if (!dutiesGroup) {
    return false;
  }

  const standardGstLedgers = [
    {
      name: 'Input CGST',
      alias: 'CGST Input',
      code: 'IN-CGST',
      group: dutiesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
      isSystem: false,
      description: 'Input Central GST on purchases and inward expenses',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'CGST',
        taxRate: 0,
      },
    },
    {
      name: 'Input SGST',
      alias: 'SGST Input',
      code: 'IN-SGST',
      group: dutiesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
      isSystem: false,
      description: 'Input State/UT GST on purchases and inward expenses',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'SGST',
        taxRate: 0,
      },
    },
    {
      name: 'Input IGST',
      alias: 'IGST Input',
      code: 'IN-IGST',
      group: dutiesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
      isSystem: false,
      description: 'Input Integrated GST on inter-state purchases and inward expenses',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'IGST',
        taxRate: 0,
      },
    },
    {
      name: 'Output CGST',
      alias: 'CGST Output',
      code: 'OUT-CGST',
      group: dutiesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      isSystem: false,
      description: 'Output Central GST on sales and outward supplies',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'CGST',
        taxRate: 0,
      },
    },
    {
      name: 'Output SGST',
      alias: 'SGST Output',
      code: 'OUT-SGST',
      group: dutiesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      isSystem: false,
      description: 'Output State/UT GST on sales and outward supplies',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'SGST',
        taxRate: 0,
      },
    },
    {
      name: 'Output IGST',
      alias: 'IGST Output',
      code: 'OUT-IGST',
      group: dutiesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      isSystem: false,
      description: 'Output Integrated GST on inter-state sales and outward supplies',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'IGST',
        taxRate: 0,
      },
    },
  ];

  for (const item of standardGstLedgers) {
    const existing = await Ledger.findOne({
      company: companyId,
      name: item.name,
    }).collation({ locale: 'en', strength: 2 });

    if (!existing) {
      await Ledger.create({
        company: companyId,
        ...item,
      });
    }
  }

  return true;
}

/**
 * Validate that an Accounting Group exists and belongs to the requested company
 */
export async function validateLedgerGroup(companyId, groupId) {
  if (!mongoose.Types.ObjectId.isValid(groupId)) {
    const err = new Error('Invalid Accounting Group ID format.');
    err.code = 'INVALID_GROUP_ID';
    err.statusCode = 400;
    throw err;
  }

  const group = await AccountingGroup.findOne({
    _id: groupId,
    company: companyId,
  });

  if (!group) {
    const err = new Error('The selected Accounting Group does not exist or does not belong to this company.');
    err.code = 'GROUP_NOT_FOUND_FOR_COMPANY';
    err.statusCode = 400;
    throw err;
  }

  if (group.status === 'inactive') {
    const err = new Error(`Cannot assign ledger to inactive group "${group.name}". Please activate the group first.`);
    err.code = 'GROUP_INACTIVE';
    err.statusCode = 400;
    throw err;
  }

  return group;
}

/**
 * A customer or vendor whose ledger carries entries or an opening balance must stay on record;
 * it can be marked Inactive instead.
 */
export async function assertPartyNotInBooks(companyId, linkedLedger, partyLabel) {
  const ledgerId = linkedLedger?._id || linkedLedger;
  if (!ledgerId) return;
  try {
    await validateLedgerDeletion(companyId, ledgerId);
  } catch (err) {
    if (!['LEDGER_REFERENCED_IN_TRANSACTIONS', 'LEDGER_HAS_OPENING_BALANCE'].includes(err.code)) return;
    const inUse = new Error(
      `Cannot delete ${partyLabel} because its account has entries or an opening balance in the books. Mark it Inactive instead.`
    );
    inUse.code = 'PARTY_IN_USE';
    inUse.statusCode = 409;
    throw inUse;
  }
}

/**
 * Validate that a ledger can be safely deleted:
 * - System ledgers (Cash, Profit & Loss A/c) are protected and cannot be deleted.
 * - Ledgers referenced by transactions or vouchers cannot be deleted.
 * - Ledgers with an opening balance cannot be deleted, because the opening balances would no longer agree.
 */
export async function validateLedgerDeletion(companyId, ledgerId) {
  const ledger = await Ledger.findOne({ _id: ledgerId, company: companyId });
  if (!ledger) {
    const err = new Error('Ledger not found.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (ledger.isSystem) {
    const err = new Error(
      `Cannot delete default account "${ledger.name}". It is required for core accounting and financial reporting integrity.`
    );
    err.code = 'SYSTEM_LEDGER_PROTECTED';
    err.statusCode = 403;
    throw err;
  }

  const [refTx, refVoucher, refInvoice, refBill] = await Promise.all([
    Transaction.findOne({
      company: companyId,
      $or: [{ ledger: ledgerId }, { 'entries.ledger': ledgerId }, { 'items.ledger': ledgerId }],
    }).select('_id').lean(),
    Voucher.findOne({
      company: companyId,
      $or: [{ party: ledgerId }, { 'entries.ledger': ledgerId }],
    }).select('_id').lean(),
    ReceivableInvoice.findOne({
      company: companyId,
      $or: [
        { customerLedger: ledgerId },
        { salesLedger: ledgerId },
        { otherChargesLedger: ledgerId },
        { discountLedger: ledgerId },
        { 'items.salesLedger': ledgerId },
      ],
    }).select('_id').lean(),
    VendorBill.findOne({
      company: companyId,
      $or: [
        { vendorLedger: ledgerId },
        { purchaseLedger: ledgerId },
        { otherChargesLedger: ledgerId },
        { tdsPayableLedger: ledgerId },
        { 'items.purchaseLedger': ledgerId },
      ],
    }).select('_id').lean(),
  ]);

  if (refTx || refVoucher || refInvoice || refBill) {
    const err = new Error(
      `Cannot delete account "${ledger.name}" because it is referenced in existing vouchers, invoices, bills, or historical transactions.`
    );
    err.code = 'LEDGER_REFERENCED_IN_TRANSACTIONS';
    err.statusCode = 400;
    throw err;
  }

  if (Number(ledger.openingBalance) > 0) {
    const err = new Error(
      `Cannot delete account "${ledger.name}" because it has an opening balance. Set the opening balance to zero first.`
    );
    err.code = 'LEDGER_HAS_OPENING_BALANCE';
    err.statusCode = 400;
    throw err;
  }

  return ledger;
}

/**
 * Calculates current debit/credit movements for ledgers within a company from posted vouchers.
 * Strictly includes only vouchers where status = 'posted' (drafts and cancelled are excluded).
 * Respects company isolation and optional date boundaries.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * When `fromDate` is given, totals cover the period and `priorSigned` holds the net movement
 * before it (Dr positive), so closing balances stay correct.
 *
 * @param {Object} options - Optional: { fromDate, toDate, ledgerIds, branchFilter }
 * @returns {Promise<Map<string, { totalDebit: number, totalCredit: number, priorSigned: number }>>}
 */
export async function getLedgerVoucherMovements(companyId, options = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    throw new Error('Invalid company ID for voucher movements calculation.');
  }

  const { fromDate, toDate, ledgerIds, branchFilter } = options;

  const matchFilter = {
    company: new mongoose.Types.ObjectId(companyId),
    status: 'posted',
  };

  const { from, to } = parseDateBounds(fromDate, toDate);
  if (to) matchFilter.date = { $lte: to };
  if (branchFilter?.isFiltered) matchFilter.branch = { $in: branchFilter.branchIds };

  const inPeriod = from ? { $gte: ['$date', from] } : true;
  const isType = (type) => ({ $and: [{ $eq: ['$entries.type', type] }, inPeriod] });

  const pipeline = [
    { $match: matchFilter },
    { $unwind: '$entries' },
  ];

  if (Array.isArray(ledgerIds) && ledgerIds.length > 0) {
    const validIds = ledgerIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    if (validIds.length > 0) {
      pipeline.push({
        $match: { 'entries.ledger': { $in: validIds } },
      });
    }
  }

  pipeline.push({
    $group: {
      _id: '$entries.ledger',
      totalDebit: {
        $sum: {
          $cond: [isType('Dr'), '$entries.amount', 0],
        },
      },
      totalCredit: {
        $sum: {
          $cond: [isType('Cr'), '$entries.amount', 0],
        },
      },
      signedToDate: {
        $sum: {
          $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', { $multiply: ['$entries.amount', -1] }],
        },
      },
    },
  });

  const aggregateResults = await Voucher.aggregate(pipeline);
  const movementsMap = new Map();

  for (const row of aggregateResults) {
    if (row._id) {
      movementsMap.set(row._id.toString(), {
        totalDebit: Math.round((row.totalDebit || 0) * 100) / 100,
        totalCredit: Math.round((row.totalCredit || 0) * 100) / 100,
        priorSigned: roundMoney((row.signedToDate || 0) - (row.totalDebit || 0) + (row.totalCredit || 0)),
      });
    }
  }

  return movementsMap;
}

/**
 * Calculates a ledger's closing balance using standard double-entry accounting:
 * Opening signed balance = opening balance if Dr, or negative opening balance if Cr.
 * Closing signed balance = opening signed balance + posted debit total - posted credit total.
 * Display a positive result as Dr and a negative result as Cr, using the absolute amount. Handle zero safely.
 *
 * @param {number} openingBalance - Always non-negative
 * @param {'Dr'|'Cr'} openingBalanceType - Default 'Dr'
 * @param {number} totalDebit - Sum of posted debits
 * @param {number} totalCredit - Sum of posted credits
 * @returns {{ closingBalance: number, closingBalanceType: 'Dr'|'Cr', closingSignedBalance: number }}
 */
export function calculateClosingBalance(
  openingBalance = 0,
  openingBalanceType = 'Dr',
  totalDebit = 0,
  totalCredit = 0
) {
  const openAmt = Math.abs(Number(openingBalance) || 0);
  const openType = openingBalanceType === 'Cr' ? 'Cr' : 'Dr';
  const openingSigned = openType === 'Cr' ? -openAmt : openAmt;

  const drMovement = Math.abs(Number(totalDebit) || 0);
  const crMovement = Math.abs(Number(totalCredit) || 0);

  const closingSigned = openingSigned + drMovement - crMovement;
  const roundedSigned = Math.round(closingSigned * 100) / 100;
  const closingBalance = Math.abs(roundedSigned);

  let closingBalanceType = openType;
  if (roundedSigned > 0) {
    closingBalanceType = 'Dr';
  } else if (roundedSigned < 0) {
    closingBalanceType = 'Cr';
  } else {
    // When zero, preserve opening balance type or default to Dr
    closingBalanceType = openType || 'Dr';
  }

  return {
    closingBalance,
    closingBalanceType,
    closingSignedBalance: roundedSigned,
  };
}

/** Closing balance of one ledger for the branches in scope. */
function closingForScope(ledger, movement, branchFilter) {
  const opening = getLedgerOpeningForScope(ledger, branchFilter);
  const start = opening.signed + (movement?.priorSigned || 0);
  let startType = opening.type;
  if (start > 0) startType = 'Dr';
  else if (start < 0) startType = 'Cr';
  return {
    opening,
    ...calculateClosingBalance(Math.abs(start), startType, movement?.totalDebit || 0, movement?.totalCredit || 0),
  };
}

/**
 * Enriches a ledger document with dynamically calculated closing balances and posted movements.
 * `openingBalance` stays the saved master value; `openingInScope` says whether the closing
 * balance includes it (a branch view leaves out ledgers of other branches).
 */
export function enrichLedgerWithBalances(ledgerDoc, movementMap = null, branchFilter = null) {
  const doc = ledgerDoc && typeof ledgerDoc.toObject === 'function'
    ? ledgerDoc.toObject()
    : { ...ledgerDoc };

  const ledgerId = (doc._id || '').toString();
  const movement = movementMap && ledgerId ? movementMap.get(ledgerId) : null;

  const totalDebit = movement ? movement.totalDebit : 0;
  const totalCredit = movement ? movement.totalCredit : 0;

  const { opening, closingBalance, closingBalanceType, closingSignedBalance } = closingForScope(
    doc,
    movement,
    branchFilter
  );

  doc.openingInScope = opening.included;
  doc.totalDebit = totalDebit;
  doc.totalCredit = totalCredit;
  doc.closingBalance = closingBalance;
  doc.closingBalanceType = closingBalanceType;
  doc.closingSignedBalance = closingSignedBalance;

  return doc;
}

/**
 * Calculate financial totals and KPI metrics for ledgers within a company:
 * - Total Ledgers count
 * - Total Opening Debit sum
 * - Total Opening Credit sum
 * - Net Opening Balance difference (Total Dr - Total Cr)
 * - Total Closing Debit & Credit sums
 * - Total Debit & Credit Movements from posted vouchers
 */
export async function calculateLedgerStats(companyId, movementMap = null, branchFilter = null) {
  const [ledgers, movements] = await Promise.all([
    Ledger.find({ company: companyId }).select('openingBalance openingBalanceType branch isSystem isActive accountType').lean(),
    movementMap ? Promise.resolve(movementMap) : getLedgerVoucherMovements(companyId, { branchFilter }),
  ]);

  let totalDr = 0;
  let totalCr = 0;
  let systemCount = 0;
  let customCount = 0;
  let activeCount = 0;
  let customerCount = 0;
  let vendorCount = 0;
  let bankCount = 0;
  let cashCount = 0;

  let totalClosingDr = 0;
  let totalClosingCr = 0;
  let totalDebitMovement = 0;
  let totalCreditMovement = 0;

  for (const l of ledgers) {
    const bal = getLedgerOpeningForScope(l, branchFilter).amount;
    if (l.openingBalanceType !== 'Cr') {
      totalDr += bal;
    } else {
      totalCr += bal;
    }

    if (l.isSystem) systemCount++;
    else customCount++;

    if (l.isActive) activeCount++;

    if (l.accountType === 'Customer') customerCount++;
    else if (l.accountType === 'Vendor') vendorCount++;
    else if (l.accountType === 'Bank') bankCount++;
    else if (l.accountType === 'Cash') cashCount++;

    const ledgerId = (l._id || '').toString();
    const mov = movements ? movements.get(ledgerId) : null;
    const lDr = mov ? mov.totalDebit : 0;
    const lCr = mov ? mov.totalCredit : 0;
    totalDebitMovement += lDr;
    totalCreditMovement += lCr;

    const { closingBalance, closingBalanceType } = closingForScope(l, mov, branchFilter);

    if (closingBalanceType === 'Dr') {
      totalClosingDr += closingBalance;
    } else {
      totalClosingCr += closingBalance;
    }
  }

  // Round to 2 decimal places to avoid IEEE floating point inaccuracies
  totalDr = Math.round(totalDr * 100) / 100;
  totalCr = Math.round(totalCr * 100) / 100;
  const netDifference = Math.round((totalDr - totalCr) * 100) / 100;

  totalClosingDr = Math.round(totalClosingDr * 100) / 100;
  totalClosingCr = Math.round(totalClosingCr * 100) / 100;
  const closingNetDifference = Math.round((totalClosingDr - totalClosingCr) * 100) / 100;

  totalDebitMovement = Math.round(totalDebitMovement * 100) / 100;
  totalCreditMovement = Math.round(totalCreditMovement * 100) / 100;

  return {
    total: ledgers.length,
    active: activeCount,
    system: systemCount,
    custom: customCount,
    customerCount,
    vendorCount,
    bankCount,
    cashCount,
    totalDr,
    totalCr,
    netDifference,
    isBalanced: Math.abs(netDifference) < 0.001,
    totalClosingDr,
    totalClosingCr,
    closingNetDifference,
    isClosingBalanced: Math.abs(closingNetDifference) < 0.001,
    totalDebitMovement,
    totalCreditMovement,
  };
}

export function resolveLedgerPrefix(accountType = 'General Ledger') {
  if (accountType === 'Customer') return 'CUST';
  if (accountType === 'Vendor') return 'VEND';
  if (accountType === 'Bank') return 'BANK';
  if (accountType === 'Cash') return 'CASH';
  if (accountType === 'Employee') return 'EMP';
  return 'ACC';
}

/**
 * Previews the next sequential ledger/account code for a company based on account type.
 * Uses centralized MasterSequence counter without mutating state.
 */
export async function getNextLedgerCode(companyId, accountType = 'General Ledger') {
  const prefix = resolveLedgerPrefix(accountType);
  const result = await previewNextCode({
    companyId,
    branchId: null,
    entityType: `Ledger:${prefix}`,
    entityPrefix: prefix,
    padLength: 3,
    model: Ledger,
    companyField: 'company',
    codeField: 'code',
  });
  return result.code;
}

/**
 * Atomically allocates the next sequential ledger/account code for a company based on account type.
 */
export async function allocateNextLedgerCode(companyId, accountType = 'General Ledger') {
  const prefix = resolveLedgerPrefix(accountType);
  const result = await allocateNextCode({
    companyId,
    branchId: null,
    entityType: `Ledger:${prefix}`,
    entityPrefix: prefix,
    padLength: 3,
    model: Ledger,
    companyField: 'company',
    codeField: 'code',
  });
  return result.code;
}

/**
 * Builds the complete Chart of Accounts hierarchical tree for a company:
 * - Predefined and custom accounting groups preserving parent-child relationships
 * - Child ledgers nested directly under each group
 * - Direct + recursive ledger count rollups
 * - Debit and Credit opening balance rollups
 * - Debit and Credit closing balance rollups
 */
export async function buildChartOfAccountsHierarchy(companyId, branchFilter = null) {
  // Ensure predefined groups and ledgers exist for this company
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);

  const [groups, rawLedgers, movements] = await Promise.all([
    AccountingGroup.find({ company: companyId })
      .populate('parent', 'name nature affectsGrossProfit isSystem')
      .sort({ isSystem: -1, name: 1 })
      .lean(),
    Ledger.find({ company: companyId })
      .sort({ isSystem: -1, name: 1 })
      .lean(),
    getLedgerVoucherMovements(companyId, { branchFilter }),
  ]);

  const ledgers = rawLedgers.map((l) => enrichLedgerWithBalances(l, movements, branchFilter));

  // Group ledgers by group ID
  const ledgersByGroup = new Map();
  for (const l of ledgers) {
    const gId = l.group ? l.group.toString() : 'unassigned';
    if (!ledgersByGroup.has(gId)) {
      ledgersByGroup.set(gId, []);
    }
    ledgersByGroup.get(gId).push(l);
  }

  // Initialize group tree map
  const groupMap = new Map();
  const roots = [];

  for (const g of groups) {
    const directLedgers = ledgersByGroup.get(g._id.toString()) || [];
    const directDr = Math.round(
      directLedgers.reduce((sum, l) => sum + (l.openingInScope && l.openingBalanceType !== 'Cr' ? (Number(l.openingBalance) || 0) : 0), 0) * 100
    ) / 100;
    const directCr = Math.round(
      directLedgers.reduce((sum, l) => sum + (l.openingInScope && l.openingBalanceType === 'Cr' ? (Number(l.openingBalance) || 0) : 0), 0) * 100
    ) / 100;
    const directClosingDr = Math.round(
      directLedgers.reduce((sum, l) => sum + (l.closingBalanceType === 'Dr' ? (Number(l.closingBalance) || 0) : 0), 0) * 100
    ) / 100;
    const directClosingCr = Math.round(
      directLedgers.reduce((sum, l) => sum + (l.closingBalanceType === 'Cr' ? (Number(l.closingBalance) || 0) : 0), 0) * 100
    ) / 100;

    const initialClosing = calculateClosingBalance(0, 'Dr', directClosingDr, directClosingCr);

    groupMap.set(g._id.toString(), {
      _id: g._id,
      name: g.name,
      alias: g.alias || '',
      code: g.code || '',
      nature: g.nature,
      parent: g.parent,
      affectsGrossProfit: Boolean(g.affectsGrossProfit),
      isSubLedger: Boolean(g.isSubLedger),
      isSystem: Boolean(g.isSystem),
      status: g.status || 'active',
      scheduleRequired: Boolean(g.scheduleRequired),
      scheduleNumber: g.scheduleNumber || '',
      nettBalance: Boolean(g.nettBalance),
      subGroupCode: g.subGroupCode || '',
      mainGroup: g.mainGroup || '',
      description: g.description || '',
      level: 0,
      path: g.name,
      subgroups: [],
      ledgers: directLedgers,
      directLedgersCount: directLedgers.length,
      totalLedgersCount: directLedgers.length,
      totalDr: directDr,
      totalCr: directCr,
      totalClosingDr: directClosingDr,
      totalClosingCr: directClosingCr,
      closingBalance: initialClosing.closingBalance,
      closingBalanceType: initialClosing.closingBalanceType,
      closingSignedBalance: initialClosing.closingSignedBalance,
    });
  }

  // Build tree links
  for (const g of groups) {
    const node = groupMap.get(g._id.toString());
    const parentId = g.parent ? (g.parent._id ? g.parent._id.toString() : g.parent.toString()) : null;

    if (parentId && groupMap.has(parentId)) {
      const parentNode = groupMap.get(parentId);
      node.level = parentNode.level + 1;
      node.path = `${parentNode.path} → ${node.name}`;
      parentNode.subgroups.push(node);
    } else {
      roots.push(node);
    }
  }

  // Bottom-up rollup for totalLedgersCount, totalDr, totalCr, totalClosingDr, totalClosingCr, closingBalance
  const rollup = (node) => {
    let subLedgerCount = 0;
    let subDr = 0;
    let subCr = 0;
    let subClosingDr = 0;
    let subClosingCr = 0;

    for (const child of node.subgroups) {
      rollup(child);
      subLedgerCount += child.totalLedgersCount;
      subDr += child.totalDr;
      subCr += child.totalCr;
      subClosingDr += child.totalClosingDr;
      subClosingCr += child.totalClosingCr;
    }

    node.totalLedgersCount = node.directLedgersCount + subLedgerCount;
    node.totalDr = Math.round((node.totalDr + subDr) * 100) / 100;
    node.totalCr = Math.round((node.totalCr + subCr) * 100) / 100;
    node.totalClosingDr = Math.round((node.totalClosingDr + subClosingDr) * 100) / 100;
    node.totalClosingCr = Math.round((node.totalClosingCr + subClosingCr) * 100) / 100;

    const groupClosing = calculateClosingBalance(0, 'Dr', node.totalClosingDr, node.totalClosingCr);
    node.closingBalance = groupClosing.closingBalance;
    node.closingBalanceType = groupClosing.closingBalanceType;
    node.closingSignedBalance = groupClosing.closingSignedBalance;
  };

  // Canonical sort: System first, then alphabetical
  const sortTreeNodes = (nodes, parent = null) => {
    nodes.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      // Set from the top down: a child can be linked before its own parent is placed
      n.level = parent ? parent.level + 1 : 0;
      n.path = parent ? `${parent.path} → ${n.name}` : n.name;
      if (n.subgroups && n.subgroups.length > 0) {
        sortTreeNodes(n.subgroups, n);
      }
    }
  };

  roots.forEach(rollup);
  sortTreeNodes(roots);

  const stats = await calculateLedgerStats(companyId, movements, branchFilter);

  return {
    roots,
    totalGroups: groups.length,
    totalLedgers: ledgers.length,
    stats,
  };
}

/**
 * Preview and validate uploaded ledger accounts before importing.
 * Identifies:
 * - Missing ledger names
 * - Unknown accounting groups (case-insensitive resolution)
 * - In-file duplicates
 * - Conflicts with existing company ledgers
 * - Format issues (PAN, GSTIN, Dr/Cr, balance)
 */
export async function previewImportLedgers(companyId, rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    const err = new Error('No rows found in uploaded file.');
    err.code = 'EMPTY_IMPORT_FILE';
    err.statusCode = 400;
    throw err;
  }

  // Fetch all company groups and existing ledgers
  const [groups, existingLedgers] = await Promise.all([
    AccountingGroup.find({ company: companyId }).lean(),
    Ledger.find({ company: companyId }).select('_id name group openingBalance openingBalanceType isSystem').lean(),
  ]);

  const groupNameMap = new Map();
  for (const g of groups) {
    groupNameMap.set(g.name.trim().toLowerCase(), g);
    if (g.alias) {
      groupNameMap.set(g.alias.trim().toLowerCase(), g);
    }
  }

  const existingLedgerMap = new Map();
  for (const l of existingLedgers) {
    existingLedgerMap.set(nameKey(l.name), l);
  }

  const seenInFileNames = new Set();
  const previewRows = [];
  let validCount = 0;
  let errorCount = 0;
  let conflictCount = 0;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const row = rawRows[idx] && typeof rawRows[idx] === 'object' ? rawRows[idx] : {};
    const errors = [];
    const warnings = [];

    const rawName = String(row.name ?? row['Ledger Name'] ?? row['ledgerName'] ?? '').replace(/\s+/g, ' ').trim();
    const rawGroup = String(row.group ?? row['Accounting Group'] ?? row['Under'] ?? row['groupName'] ?? '').trim();
    const rawAlias = String(row.alias ?? row['Alias'] ?? '').trim();
    const rawCode = String(row.code ?? row['Ledger Code'] ?? row['code'] ?? '').trim();
    const rawBalance = row.openingBalance ?? row['Opening Balance'] ?? row['balance'];
    const openingBalanceProvided =
      row.openingBalanceProvided !== false && rawBalance !== undefined && rawBalance !== null && String(rawBalance).trim() !== '';
    const rawBalType = String(row.openingBalanceType ?? row['Dr/Cr'] ?? row['Type'] ?? '').trim();

    // Mailing
    const rawMailingName = String(row.mailingName ?? row['Mailing Name'] ?? rawName ?? '').trim();
    const rawAddress = String(row.address ?? row['Address'] ?? '').trim();
    const rawState = String(row.state ?? row['State'] ?? '').trim();
    const rawCity = String(row.city ?? row['City'] ?? '').trim();
    const rawCountry = String(row.country ?? row['Country'] ?? 'India').trim();
    const rawPincode = String(row.pincode ?? row['Pincode'] ?? row['PIN Code'] ?? '').trim();
    const rawPhone = String(row.phone ?? row['Phone'] ?? '').trim();
    const rawEmail = String(row.email ?? row['Email'] ?? '').trim();

    // Tax
    const rawPan = String(row.panNumber ?? row['PAN'] ?? row['pan'] ?? '').trim().toUpperCase();
    const rawGstin = String(row.gstin ?? row['GSTIN'] ?? row['GSTIN/UIN'] ?? '').trim().toUpperCase();
    const rawGstType = String(row.gstRegistrationType ?? row['GST Registration Type'] ?? 'Unregistered').trim();
    const rawTaxType = String(row.taxType ?? row['Tax Type'] ?? 'Not Applicable').trim();
    const rawTaxSubtype = String(row.taxSubtype ?? row['Tax Subtype'] ?? '').trim();
    const rawTaxRate = Number(row.taxRate ?? row['Tax Rate %'] ?? row['taxPercentage'] ?? 0) || 0;

    // Banking
    const rawBankName = String(row.bankName ?? row['Bank Name'] ?? '').trim();
    const rawAccNum = String(row.accountNumber ?? row['Account Number'] ?? row['Bank A/c No'] ?? '').trim();
    const rawIfsc = String(row.ifscCode ?? row['IFSC Code'] ?? row['IFSC'] ?? '').trim().toUpperCase();
    const rawBranch = String(row.branchName ?? row['Branch Name'] ?? row['Branch'] ?? '').trim();

    // Controls
    const rawBillByBill = Boolean(
      row.maintainBalancesBillByBill === true ||
      row['Maintain Balances Bill-by-Bill'] === 'Yes' ||
      row['Bill-by-Bill'] === 'Yes' ||
      String(row.maintainBalancesBillByBill).toLowerCase() === 'true'
    );
    const rawCreditPeriod = Math.max(0, parseInt(row.defaultCreditPeriod ?? row['Credit Period'] ?? 0, 10) || 0);

    // 1. Ledger Name Validation
    if (!rawName) {
      errors.push('Ledger Name is required.');
    } else if (rawName.length > 120) {
      errors.push('Ledger Name cannot exceed 120 characters.');
    }

    // 2. In-File Duplicate Check
    const nameLower = nameKey(rawName);
    if (rawName) {
      if (seenInFileNames.has(nameLower)) {
        errors.push(`Duplicate ledger name "${rawName}" in this file.`);
      } else {
        seenInFileNames.add(nameLower);
      }
    }

    // 3. Group Resolution
    let matchedGroup = null;
    if (!rawGroup) {
      errors.push('Accounting Group ("Under") is required.');
    } else {
      matchedGroup = groupNameMap.get(rawGroup.toLowerCase());
      if (!matchedGroup) {
        errors.push(`Unknown Accounting Group "${rawGroup}". Group must already exist in company.`);
      }
    }

    // 4. Opening Balance Validation
    const numBalance = parseMoney(rawBalance);
    if (isNaN(numBalance) || numBalance < 0) {
      errors.push(`Opening Balance "${rawBalance}" must be a valid non-negative number. Use the Dr/Cr column for credit balances.`);
    } else if (numBalance > MAX_MONEY) {
      errors.push('Opening Balance is too large.');
    }

    // 5. Balance Type (Dr / Cr)
    let balType = 'Dr';
    if (rawBalType) {
      const normBalType = rawBalType.toUpperCase();
      if (normBalType === 'DR' || normBalType === 'DEBIT') {
        balType = 'Dr';
      } else if (normBalType === 'CR' || normBalType === 'CREDIT') {
        balType = 'Cr';
      } else {
        errors.push(`Invalid Dr/Cr balance direction "${rawBalType}". Must be "Dr" or "Cr".`);
      }
    } else if (matchedGroup) {
      // Auto-suggest Dr/Cr based on group nature
      balType = (matchedGroup.nature === 'Liabilities' || matchedGroup.nature === 'Income') ? 'Cr' : 'Dr';
    }

    // 6. Existing Conflict Check
    let isConflict = false;
    let existingLedger = null;
    if (rawName && existingLedgerMap.has(nameLower)) {
      isConflict = true;
      existingLedger = existingLedgerMap.get(nameLower);
    }

    // 7. PAN / GSTIN Format checks
    if (rawPan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(rawPan)) {
      warnings.push(`PAN format "${rawPan}" is non-standard (expected 5 letters + 4 digits + 1 letter).`);
    }
    if (rawGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(rawGstin)) {
      warnings.push(`GSTIN format "${rawGstin}" does not match standard 15-character GST structure.`);
    }

    // Determine row status
    let status = 'VALID';
    if (errors.length > 0) {
      status = 'ERROR';
      errorCount++;
    } else if (isConflict) {
      status = 'CONFLICT';
      conflictCount++;
    } else {
      validCount++;
    }

    previewRows.push({
      rowIndex: idx + 1,
      status,
      errors,
      warnings,
      isConflict,
      existingLedger: existingLedger ? { _id: existingLedger._id, isSystem: existingLedger.isSystem } : null,
      parsedData: {
        name: rawName,
        alias: rawAlias,
        code: rawCode,
        groupName: rawGroup,
        groupId: matchedGroup ? matchedGroup._id : null,
        groupNature: matchedGroup ? matchedGroup.nature : null,
        openingBalance: isNaN(numBalance) ? 0 : roundMoney(Math.max(0, numBalance)),
        openingBalanceProvided,
        openingBalanceType: balType,
        mailingDetails: {
          name: rawMailingName,
          address: rawAddress,
          state: rawState,
          city: rawCity,
          country: rawCountry,
          pincode: rawPincode,
          phone: rawPhone,
          email: rawEmail,
        },
        taxDetails: {
          panNumber: rawPan,
          gstin: rawGstin,
          gstRegistrationType: ['Regular', 'Composition', 'Consumer', 'Unregistered'].includes(rawGstType) ? rawGstType : 'Unregistered',
          taxType: ['GST', 'TDS', 'TCS', 'Other'].includes(rawTaxType) ? rawTaxType : 'Not Applicable',
          taxSubtype: rawTaxSubtype,
          taxRate: rawTaxRate,
        },
        bankingDetails: {
          bankName: rawBankName,
          accountNumber: rawAccNum,
          ifscCode: rawIfsc,
          branchName: rawBranch,
        },
        maintainBalancesBillByBill: rawBillByBill || Boolean(matchedGroup && (matchedGroup.name === 'Sundry Debtors' || matchedGroup.name === 'Sundry Creditors')),
        defaultCreditPeriod: rawCreditPeriod,
      },
    });
  }

  return {
    totalRows: rawRows.length,
    validCount,
    errorCount,
    conflictCount,
    rows: previewRows,
  };
}

/**
 * Execute import of ledgers into the company database following the user's chosen policy.
 */
function toImportRow(parsed = {}) {
  const mailing = parsed.mailingDetails || {};
  const tax = parsed.taxDetails || {};
  const banking = parsed.bankingDetails || {};
  return {
    name: parsed.name,
    group: parsed.groupName,
    alias: parsed.alias,
    code: parsed.code,
    openingBalance: parsed.openingBalance,
    openingBalanceProvided: parsed.openingBalanceProvided,
    openingBalanceType: parsed.openingBalanceType,
    mailingName: mailing.name,
    address: mailing.address,
    state: mailing.state,
    city: mailing.city,
    country: mailing.country,
    pincode: mailing.pincode,
    phone: mailing.phone,
    email: mailing.email,
    panNumber: tax.panNumber,
    gstin: tax.gstin,
    gstRegistrationType: tax.gstRegistrationType,
    taxType: tax.taxType,
    taxSubtype: tax.taxSubtype,
    taxRate: tax.taxRate,
    bankName: banking.bankName,
    accountNumber: banking.accountNumber,
    ifscCode: banking.ifscCode,
    branchName: banking.branchName,
    maintainBalancesBillByBill: parsed.maintainBalancesBillByBill,
    defaultCreditPeriod: parsed.defaultCreditPeriod,
  };
}

/** The preview comes back from the browser, so every row is checked again against the live company. */
async function recheckImportPreview(companyId, submitted) {
  const rows = (Array.isArray(submitted?.rows) ? submitted.rows : []).map((row) => row || {});
  if (rows.length === 0) {
    const err = new Error('No rows found to import.');
    err.code = 'EMPTY_IMPORT_FILE';
    err.statusCode = 400;
    throw err;
  }
  const checked = await previewImportLedgers(companyId, rows.map((row) => toImportRow(row.parsedData)));
  checked.rows.forEach((row, index) => {
    row.rowIndex = rows[index].rowIndex || row.rowIndex;
    if (rows[index].status === 'ERROR' && row.status !== 'ERROR') {
      row.status = 'ERROR';
      row.errors = Array.isArray(rows[index].errors) ? rows[index].errors : [];
      checked.errorCount++;
    }
  });
  return checked;
}

/** Fields of an existing ledger to change: only columns that actually had a value in the file. */
function buildImportUpdate(parsed) {
  const update = { group: parsed.groupId };
  const setIfFilled = (path, value) => {
    if (value !== undefined && value !== null && value !== '') update[path] = value;
  };
  setIfFilled('alias', parsed.alias);
  for (const section of ['mailingDetails', 'taxDetails', 'bankingDetails']) {
    for (const [key, value] of Object.entries(parsed[section] || {})) {
      const isDefault =
        (section === 'mailingDetails' && key === 'name' && value === parsed.name) ||
        (key === 'country' && value === 'India') ||
        (key === 'gstRegistrationType' && value === 'Unregistered') ||
        (key === 'taxType' && value === 'Not Applicable') ||
        (key === 'taxRate' && !value);
      if (!isDefault) setIfFilled(`${section}.${key}`, value);
    }
  }
  if (parsed.openingBalanceProvided) {
    update.openingBalance = parsed.openingBalance;
    update.openingBalanceType = parsed.openingBalanceType;
  }
  if (parsed.maintainBalancesBillByBill) update.maintainBalancesBillByBill = true;
  if (parsed.defaultCreditPeriod > 0) update.defaultCreditPeriod = parsed.defaultCreditPeriod;
  return update;
}

export async function executeImportLedgers(companyId, submittedPreview, options = {}) {
  const {
    conflictPolicy = 'skip', // 'skip' | 'update' | 'error'
    errorPolicy = 'import_valid', // 'import_valid' | 'reject_all'
    userId = null,
  } = options;
  const previewResult = await recheckImportPreview(companyId, submittedPreview);

  if (errorPolicy === 'reject_all' && previewResult.errorCount > 0) {
    const err = new Error(`Import rejected: ${previewResult.errorCount} row(s) contain validation errors.`);
    err.code = 'IMPORT_REJECTED_ERRORS_EXIST';
    err.statusCode = 400;
    throw err;
  }

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const failureErrors = [];

  for (const item of previewResult.rows) {
    if (item.status === 'ERROR') {
      skippedCount++;
      continue;
    }

    const { parsedData, isConflict, existingLedger } = item;

    if (isConflict) {
      if (existingLedger?.isSystem) {
        // System ledgers (Cash, P&L) can never be overwritten by import
        skippedCount++;
        continue;
      }

      if (conflictPolicy === 'skip') {
        skippedCount++;
        continue;
      }

      if (conflictPolicy === 'update' && existingLedger) {
        try {
          await Ledger.updateOne(
            { _id: existingLedger._id, company: companyId },
            {
              $set: buildImportUpdate(parsedData),
            }
          );
          updatedCount++;
          const syncedDoc = await Ledger.findOne({ _id: existingLedger._id, company: companyId });
          if (syncedDoc && ['Customer', 'Vendor'].includes(syncedDoc.accountType)) {
            await syncLedgerToPartyMaster(syncedDoc, { userId });
          }
        } catch (err) {
          failureErrors.push({ row: item.rowIndex, name: parsedData.name, message: err.message });
        }
        continue;
      }

      failureErrors.push({
        row: item.rowIndex,
        name: parsedData.name,
        message: `A ledger named "${parsedData.name}" already exists.`,
      });
      continue;
    }

    // Create new ledger
    let created = null;
    try {
      const group = await AccountingGroup.findOne({ _id: parsedData.groupId, company: companyId })
        .select('name parent status')
        .lean();
      if (group?.status === 'inactive') throw new Error(`Accounting Group "${group.name}" is inactive.`);
      const accountType = (await inferPartyAccountType(companyId, group)) || 'General Ledger';
      const code = cleanName(parsedData.code).toUpperCase();
      if (code) {
        const codeTaken = await Ledger.findOne({ company: companyId, code })
          .collation({ locale: 'en', strength: 2 })
          .select('_id')
          .lean();
        if (codeTaken) throw new Error(`Account code "${code}" already exists in this company.`);
      }
      created = await Ledger.create({
        company: companyId,
        name: parsedData.name,
        alias: parsedData.alias,
        accountType,
        code: code || (await allocateNextLedgerCode(companyId, accountType)),
        group: parsedData.groupId,
        openingBalance: parsedData.openingBalance,
        openingBalanceType: parsedData.openingBalanceType,
        mailingDetails: parsedData.mailingDetails,
        taxDetails: parsedData.taxDetails,
        bankingDetails: parsedData.bankingDetails,
        maintainBalancesBillByBill: parsedData.maintainBalancesBillByBill,
        defaultCreditPeriod: parsedData.defaultCreditPeriod,
        isSystem: false,
        isActive: true,
      });
      if (accountType !== 'General Ledger') await syncLedgerToPartyMaster(created, { userId });
      createdCount++;
    } catch (err) {
      if (created) await Ledger.deleteOne({ _id: created._id, company: companyId });
      failureErrors.push({ row: item.rowIndex, name: parsedData.name, message: err.message });
    }
  }

  const updatedStats = await calculateLedgerStats(companyId);

  return {
    success: failureErrors.length === 0,
    createdCount,
    updatedCount,
    skippedCount,
    failedCount: failureErrors.length,
    errors: failureErrors,
    stats: updatedStats,
  };
}

import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Transaction from '../models/Transaction.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';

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

  return group;
}

/**
 * Validate that a ledger can be safely deleted:
 * - System ledgers (Cash, Profit & Loss A/c) are protected and cannot be deleted.
 * - Ledgers referenced by transactions or vouchers cannot be deleted.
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
    const err = new Error(`Cannot delete system-defined ledger "${ledger.name}". System accounts are required for accounting integrity.`);
    err.code = 'SYSTEM_LEDGER_PROTECTED';
    err.statusCode = 403;
    throw err;
  }

  // Check if any transaction references this ledger
  // Future-proofing: check Transaction schema for ledger references or line items
  const referencingTransaction = await Transaction.findOne({
    company: companyId,
    $or: [{ ledger: ledgerId }, { 'entries.ledger': ledgerId }, { 'items.ledger': ledgerId }],
  });

  if (referencingTransaction) {
    const err = new Error(`Cannot delete ledger "${ledger.name}" because it is referenced in posted accounting transactions or vouchers.`);
    err.code = 'LEDGER_REFERENCED_IN_TRANSACTIONS';
    err.statusCode = 400;
    throw err;
  }

  return ledger;
}

/**
 * Calculate financial totals and KPI metrics for ledgers within a company:
 * - Total Ledgers count
 * - Total Opening Debit sum
 * - Total Opening Credit sum
 * - Net Opening Balance difference (Total Dr - Total Cr)
 */
export async function calculateLedgerStats(companyId) {
  const ledgers = await Ledger.find({ company: companyId }).select('openingBalance openingBalanceType isSystem isActive');

  let totalDr = 0;
  let totalCr = 0;
  let systemCount = 0;
  let customCount = 0;
  let activeCount = 0;

  for (const l of ledgers) {
    const bal = Number(l.openingBalance) || 0;
    if (l.openingBalanceType === 'Dr') {
      totalDr += bal;
    } else {
      totalCr += bal;
    }

    if (l.isSystem) systemCount++;
    else customCount++;

    if (l.isActive) activeCount++;
  }

  // Round to 2 decimal places to avoid IEEE floating point inaccuracies
  totalDr = Math.round(totalDr * 100) / 100;
  totalCr = Math.round(totalCr * 100) / 100;
  const netDifference = Math.round((totalDr - totalCr) * 100) / 100;

  return {
    total: ledgers.length,
    active: activeCount,
    system: systemCount,
    custom: customCount,
    totalDr,
    totalCr,
    netDifference,
    isBalanced: Math.abs(netDifference) < 0.001,
  };
}

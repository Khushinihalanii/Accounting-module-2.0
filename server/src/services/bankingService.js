import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import BankReconciliation from '../models/BankReconciliation.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import BankStatement from '../models/BankStatement.js';
import BankStatementEntry from '../models/BankStatementEntry.js';
import { formatLedgerParticulars } from './ledgerReportService.js';
import { isCashOrBankLedger } from './voucherService.js';
import { escapeRegex } from '../utils/regex.js';
import { sanitizeScalarFilter } from '../utils/dto.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';
import { MAX_MONEY, parseMoney, requireMoney, roundMoney } from '../utils/money.js';
import { withTextFields } from '../utils/textInput.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const PARTY_ACCOUNT_TYPES = ['Customer', 'Vendor', 'Employee'];
const BANK_TEXT_FIELDS = [
  'name',
  'code',
  'accountNumber',
  'ifscCode',
  'bankName',
  'branchName',
  'accountType',
  'accountHolderName',
  'chequeBookName',
  'chequeFrom',
  'chequeTo',
];

function bankingError(message, code = 'VALIDATION_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function requireId(value, label) {
  if (!value || !mongoose.Types.ObjectId.isValid(String(value))) {
    throw bankingError(`Please select a valid ${label}.`);
  }
  return new mongoose.Types.ObjectId(String(value));
}

function isInScope(scope, branchId) {
  if (!scope?.isFiltered) return true;
  return (scope.branchIds || []).some((id) => String(id || '') === String(branchId || ''));
}

function assertVoucherInScope(voucher, scope) {
  if (!isInScope(scope, voucher.branch)) {
    throw bankingError('Access denied. You do not have permission to reconcile vouchers of this branch.', 'FORBIDDEN', 403);
  }
}

/** Bank ledger of this company. A ledger without a branch is shared by all branches. */
async function requireBankLedger(companyId, ledgerId, scope = null) {
  const ledger = await Ledger.findOne({ _id: requireId(ledgerId, 'bank account'), company: companyId })
    .populate('group', 'name nature')
    .lean();
  if (!ledger) throw bankingError('Bank ledger not found.', 'NOT_FOUND', 404);
  if (!(await isBankLedger(companyId, ledger))) {
    throw bankingError(`"${ledger.name}" is not a bank account.`, 'NOT_A_BANK_LEDGER');
  }
  if (ledger.branch && !isInScope(scope, ledger.branch)) {
    throw bankingError('Access denied. This bank account belongs to another branch.', 'FORBIDDEN', 403);
  }
  return ledger;
}

async function refreshStatementCounts(statementId) {
  if (!statementId) return;
  const [reconciledRows, unreconciledRows] = await Promise.all([
    BankStatementEntry.countDocuments({ statement: statementId, status: { $in: ['matched', 'partially_matched'] } }),
    BankStatementEntry.countDocuments({ statement: statementId, status: 'unmatched' }),
  ]);
  await BankStatement.findByIdAndUpdate(statementId, { reconciledRows, unreconciledRows });
}

async function clearReconciliation(recon, action, userId, remarks) {
  recon.auditTrail.push({
    action,
    performedBy: userId,
    performedAt: new Date(),
    previousBankDate: recon.bankDate,
    newBankDate: null,
    remarks,
  });
  recon.status = 'unreconciled';
  recon.bankDate = null;
  recon.matchedStatementEntry = null;
  recon.matchType = '';
  recon.reconciledAt = null;
  recon.reconciledBy = null;
  await recon.save();
}

/**
 * Determine if a ledger is a Bank Account (vs Cash or General)
 */
export async function isBankLedger(companyId, ledgerDoc) {
  if (!ledgerDoc) return false;
  if (ledgerDoc.accountType === 'Bank') return true;
  // A party's own bank details do not make its ledger one of the company's bank accounts
  if (PARTY_ACCOUNT_TYPES.includes(ledgerDoc.accountType)) return false;
  if (ledgerDoc.bankingDetails?.accountNumber && ledgerDoc.bankingDetails.accountNumber.trim().length > 0) return true;

  const groupId = ledgerDoc.group?._id || ledgerDoc.group;
  if (!groupId) return false;

  const group = await AccountingGroup.findById(groupId).lean();
  if (!group) return false;

  const gName = (group.name || '').toLowerCase();
  return (
    gName.includes('bank account') ||
    gName.includes('bank od') ||
    gName.includes('bank occ') ||
    gName.includes('bank')
  );
}

/**
 * Determine if a ledger is a Cash Account
 */
export async function isCashLedger(companyId, ledgerDoc) {
  if (!ledgerDoc) return false;
  if (ledgerDoc.accountType === 'Cash') return true;
  if (ledgerDoc.isSystem && (ledgerDoc.name || '').toLowerCase() === 'cash') return true;

  const groupId = ledgerDoc.group?._id || ledgerDoc.group;
  if (!groupId) return false;

  const group = await AccountingGroup.findById(groupId).lean();
  if (!group) return false;

  const gName = (group.name || '').toLowerCase();
  return gName.includes('cash-in-hand') || gName.includes('cash in hand') || gName.includes('petty cash');
}

/**
 * Calculate dynamic current book balance for a ledger up to asOfDate
 */
export async function calculateDynamicLedgerBalance(companyId, ledgerId, asOfDate = new Date(), scope = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const lId = new mongoose.Types.ObjectId(ledgerId);
  const toDate = new Date(asOfDate);
  toDate.setHours(23, 59, 59, 999);

  const ledger = await Ledger.findOne({ _id: lId, company: compId }).lean();
  if (!ledger) return { bookBalance: 0, openingBalance: 0, totalDebit: 0, totalCredit: 0 };

  const initialBalance = getLedgerOpeningForScope(ledger, scope).signed;

  const vouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    date: { $lte: toDate },
    'entries.ledger': lId,
    ...(scope?.isFiltered ? { branch: { $in: scope.branchIds } } : {}),
  })
    .select('entries date')
    .lean();

  let totalDebit = 0;
  let totalCredit = 0;

  for (const v of vouchers) {
    for (const e of v.entries) {
      if ((e.ledger?._id || e.ledger).toString() === lId.toString()) {
        const amt = Number(e.amount) || 0;
        if (e.type === 'Dr') {
          totalDebit += amt;
        } else {
          totalCredit += amt;
        }
      }
    }
  }

  const netMovements = totalDebit - totalCredit;
  const bookBalance = Math.round((initialBalance + netMovements) * 100) / 100;

  return {
    bookBalance,
    openingBalance: initialBalance,
    totalDebit: Math.round(totalDebit * 100) / 100,
    totalCredit: Math.round(totalCredit * 100) / 100,
    balanceType: bookBalance >= 0 ? 'Dr' : 'Cr',
  };
}

/**
 * 1. Bank Account Management: Get all Bank and Cash accounts for a company
 */
export async function getBankAccounts(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { includeInactive = false, search, _branchScope: scope = null } = query;

  const filter = { company: compId };
  if (!includeInactive) filter.isActive = true;

  const safeSearch = escapeRegex(search);
  if (safeSearch) {
    const sRegex = new RegExp(safeSearch, 'i');
    filter.$or = [
      { name: sRegex },
      { code: sRegex },
      { 'bankingDetails.bankName': sRegex },
      { 'bankingDetails.accountNumber': sRegex },
    ];
  }

  const allLedgers = await Ledger.find(filter)
    .populate('group', 'name nature code')
    .sort({ name: 1 })
    .lean();

  const bankAccounts = [];
  const cashAccounts = [];

  let totalBankBalance = 0;
  let totalCashBalance = 0;

  for (const l of allLedgers) {
    const isBank = await isBankLedger(compId, l);
    const isCash = await isCashLedger(compId, l);

    if (!isBank && !isCash) continue;

    const balanceInfo = await calculateDynamicLedgerBalance(compId, l._id, new Date(), scope);

    // Count unreconciled transactions for bank ledgers
    let unreconciledCount = 0;
    let latestStatement = null;

    if (isBank) {
      // Find vouchers for this bank ledger
      const bankVouchers = await Voucher.find({
        company: compId,
        status: 'posted',
        'entries.ledger': l._id,
        ...(scope?.isFiltered ? { branch: { $in: scope.branchIds } } : {}),
      })
        .select('_id entries')
        .lean();

      const reconciledEntryIds = new Set(
        (
          await BankReconciliation.distinct('voucherEntryId', {
            company: compId,
            bankLedger: l._id,
            status: 'reconciled',
          })
        ).map(String)
      );

      for (const bv of bankVouchers) {
        for (const e of bv.entries) {
          if ((e.ledger?._id || e.ledger).toString() === l._id.toString() && !reconciledEntryIds.has(String(e._id))) {
            unreconciledCount++;
          }
        }
      }

      latestStatement = await BankStatement.findOne({
        company: compId,
        bankLedger: l._id,
      })
        .sort({ statementToDate: -1, createdAt: -1 })
        .select('fileName closingBalance importedAt totalRows reconciledRows')
        .lean();
    }

    const accountObj = {
      _id: l._id,
      name: l.name,
      code: l.code || '',
      accountType: l.accountType,
      group: l.group,
      branch: l.branch || null,
      openingBalance: l.openingBalance || 0,
      openingBalanceType: l.openingBalanceType || 'Dr',
      currentBalance: balanceInfo.bookBalance,
      balanceType: balanceInfo.balanceType,
      isActive: l.isActive !== false,
      isSystem: l.isSystem === true,
      bankingDetails: {
        accountHolderName: l.bankingDetails?.accountHolderName || l.name,
        accountNumber: l.bankingDetails?.accountNumber || '',
        ifscCode: l.bankingDetails?.ifscCode || '',
        bankName: l.bankingDetails?.bankName || '',
        branchName: l.bankingDetails?.branchName || '',
        bankAccountType: l.bankingDetails?.bankAccountType || 'Current',
        bsrCode: l.bankingDetails?.bsrCode || '',
        enableChequePrinting: l.bankingDetails?.enableChequePrinting || false,
        chequeBookName: l.bankingDetails?.chequeBookName || '',
        chequeFrom: l.bankingDetails?.chequeFrom || '',
        chequeTo: l.bankingDetails?.chequeTo || '',
      },
      unreconciledCount,
      latestStatement,
    };

    if (isBank) {
      bankAccounts.push(accountObj);
      totalBankBalance += balanceInfo.bookBalance;
    } else {
      cashAccounts.push(accountObj);
      totalCashBalance += balanceInfo.bookBalance;
    }
  }

  return {
    bankAccounts,
    cashAccounts,
    summary: {
      totalBankBalance: Math.round(totalBankBalance * 100) / 100,
      totalCashBalance: Math.round(totalCashBalance * 100) / 100,
      totalCombinedBalance: Math.round((totalBankBalance + totalCashBalance) * 100) / 100,
      totalBankAccounts: bankAccounts.length,
      totalCashAccounts: cashAccounts.length,
    },
  };
}

/**
 * 1. Bank Account Management: Create a new Bank Account Ledger
 */
export async function createBankAccount(companyId, data, userId = null) {
  return withCompanyBooksLock(companyId, () => createBankAccountLocked(companyId, data, userId));
}

function requireBankOpening(value) {
  return requireMoney(value, 'Opening balance (select Cr for an overdrawn account)');
}

async function assertAccountNumberFree(compId, accountNumber, excludeId = null) {
  const number = (accountNumber || '').trim();
  if (!number) return;
  const existing = await Ledger.findOne({
    company: compId,
    accountType: 'Bank',
    'bankingDetails.accountNumber': number,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
  if (existing) {
    throw bankingError(`Account number ${number} is already used by "${existing.name}".`, 'DUPLICATE_ACCOUNT_NUMBER', 409);
  }
}

async function createBankAccountLocked(companyId, rawData, userId) {
  const data = withTextFields(rawData || {}, BANK_TEXT_FIELDS);
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    name,
    code,
    accountNumber,
    ifscCode,
    bankName,
    branchName,
    accountType = 'Current',
    accountHolderName,
    openingBalance = 0,
    openingBalanceType = 'Dr',
    isOverdraft = false,
    enableChequePrinting = false,
    chequeBookName,
    chequeFrom,
    chequeTo,
  } = data;

  if (!name || !name.trim()) {
    const err = new Error('Bank account ledger name is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Find appropriate Group: 'Bank Accounts' or 'Bank OD A/c'
  const targetGroupName = isOverdraft ? /^bank od/i : /^bank accounts/i;
  let targetGroup = await AccountingGroup.findOne({
    company: compId,
    name: targetGroupName,
  }).lean();

  if (!targetGroup) {
    // Fallback to Current Assets or create group if missing
    targetGroup = await AccountingGroup.findOne({ company: compId, name: /^current assets/i }).lean();
    if (!targetGroup) {
      const anyGroup = await AccountingGroup.findOne({ company: compId }).lean();
      targetGroup = anyGroup;
    }
  }

  // Check duplicate ledger name within company
  const existingName = await Ledger.findOne({
    company: compId,
    name: new RegExp(`^${escapeRegex(name, 200)}$`, 'i'),
  }).lean();

  if (existingName) {
    const err = new Error(`A ledger with the name "${name.trim()}" already exists in this company.`);
    err.code = 'DUPLICATE_NAME';
    err.statusCode = 400;
    throw err;
  }
  await assertAccountNumberFree(compId, accountNumber);

  const ledger = new Ledger({
    company: compId,
    name: name.trim(),
    code: code ? code.trim() : '',
    accountType: 'Bank',
    group: targetGroup._id,
    openingBalance: requireBankOpening(openingBalance),
    openingBalanceType: openingBalanceType === 'Cr' ? 'Cr' : 'Dr',
    bankingDetails: {
      accountHolderName: accountHolderName ? accountHolderName.trim() : name.trim(),
      accountNumber: accountNumber ? accountNumber.trim() : '',
      ifscCode: ifscCode ? ifscCode.trim().toUpperCase() : '',
      bankName: bankName ? bankName.trim() : '',
      branchName: branchName ? branchName.trim() : '',
      bankAccountType: accountType,
      enableChequePrinting: Boolean(enableChequePrinting),
      chequeBookName: chequeBookName ? chequeBookName.trim() : '',
      chequeFrom: chequeFrom ? chequeFrom.trim() : '',
      chequeTo: chequeTo ? chequeTo.trim() : '',
    },
    isActive: true,
  });

  await ledger.save();
  return ledger;
}

/**
 * 1. Bank Account Management: Update Bank Account Details
 */
export async function updateBankAccount(companyId, ledgerId, data, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => updateBankAccountLocked(companyId, ledgerId, data, userId, scope));
}

async function updateBankAccountLocked(companyId, ledgerId, rawData, userId, scope) {
  const data = withTextFields(rawData || {}, BANK_TEXT_FIELDS);
  const compId = new mongoose.Types.ObjectId(companyId);
  const lId = (await requireBankLedger(compId, ledgerId, scope))._id;

  const ledger = await Ledger.findOne({ _id: lId, company: compId });
  if (!ledger) {
    const err = new Error('Bank account ledger not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const {
    name,
    code,
    accountNumber,
    ifscCode,
    bankName,
    branchName,
    accountType,
    accountHolderName,
    openingBalance,
    openingBalanceType,
    isActive,
    enableChequePrinting,
    chequeBookName,
    chequeFrom,
    chequeTo,
  } = data;

  if (name && name.trim()) {
    const sameName = await Ledger.findOne({
      _id: { $ne: lId },
      company: compId,
      name: new RegExp(`^${escapeRegex(name, 200)}$`, 'i'),
    }).lean();
    if (sameName) {
      throw bankingError(`A ledger with the name "${name.trim()}" already exists in this company.`, 'DUPLICATE_NAME');
    }
    ledger.name = name.trim();
  }
  if (accountNumber !== undefined && accountNumber.trim() !== (ledger.bankingDetails?.accountNumber || '')) {
    await assertAccountNumberFree(compId, accountNumber, lId);
  }
  if (code !== undefined) ledger.code = code ? code.trim() : '';
  if (openingBalance !== undefined) ledger.openingBalance = requireBankOpening(openingBalance);
  if (openingBalanceType) ledger.openingBalanceType = openingBalanceType;
  if (isActive !== undefined) ledger.isActive = Boolean(isActive);

  ledger.bankingDetails = {
    accountHolderName: accountHolderName !== undefined ? accountHolderName.trim() : ledger.bankingDetails?.accountHolderName || ledger.name,
    accountNumber: accountNumber !== undefined ? accountNumber.trim() : ledger.bankingDetails?.accountNumber || '',
    ifscCode: ifscCode !== undefined ? ifscCode.trim().toUpperCase() : ledger.bankingDetails?.ifscCode || '',
    bankName: bankName !== undefined ? bankName.trim() : ledger.bankingDetails?.bankName || '',
    branchName: branchName !== undefined ? branchName.trim() : ledger.bankingDetails?.branchName || '',
    bankAccountType: accountType !== undefined ? accountType : ledger.bankingDetails?.bankAccountType || 'Current',
    enableChequePrinting: enableChequePrinting !== undefined ? Boolean(enableChequePrinting) : ledger.bankingDetails?.enableChequePrinting || false,
    chequeBookName: chequeBookName !== undefined ? chequeBookName.trim() : ledger.bankingDetails?.chequeBookName || '',
    chequeFrom: chequeFrom !== undefined ? chequeFrom.trim() : ledger.bankingDetails?.chequeFrom || '',
    chequeTo: chequeTo !== undefined ? chequeTo.trim() : ledger.bankingDetails?.chequeTo || '',
  };

  await ledger.save();
  return ledger;
}

/**
 * 2. Bank Reconciliation: Fetch transactions, calculate BRS balances, and match status
 */
export async function getBankReconciliation(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    bankLedgerId,
    fromDate: rawFromDate,
    toDate: rawToDate,
    status = 'all', // 'all' | 'unreconciled' | 'reconciled'
    search,
  } = query;

  if (!bankLedgerId) {
    const err = new Error('Bank Ledger ID is required for reconciliation.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const bankLedger = await requireBankLedger(compId, bankLedgerId);
  const bId = bankLedger._id;

  const toDate = rawToDate ? new Date(rawToDate) : new Date();
  toDate.setHours(23, 59, 59, 999);

  let fromDate;
  if (rawFromDate) {
    fromDate = new Date(rawFromDate);
    fromDate.setHours(0, 0, 0, 0);
  } else {
    // Default to start of current financial year or 1 year prior
    fromDate = new Date(toDate.getFullYear(), 3, 1);
    if (toDate < fromDate) fromDate = new Date(toDate.getFullYear() - 1, 3, 1);
  }
  if (isNaN(toDate.getTime()) || isNaN(fromDate.getTime())) {
    throw bankingError('Please enter valid From and To dates.');
  }
  if (fromDate > toDate) throw bankingError('From date cannot be after To date.');

  // 1. Reconciliation records of this bank ledger
  const reconciliations = await BankReconciliation.find({
    company: compId,
    bankLedger: bId,
  })
    .populate('reconciledBy', 'name email username')
    .populate('matchedStatementEntry', 'date narration referenceNumber amount type')
    .lean();

  const reconMap = new Map();
  for (const r of reconciliations) {
    const key = `${r.voucher.toString()}_${r.voucherEntryId.toString()}`;
    reconMap.set(key, r);
  }
  // An entry the bank cleared after the closing date was still outstanding on that date
  const isClearedByToDate = (recon) =>
    Boolean(recon && recon.status === 'reconciled' && recon.bankDate && new Date(recon.bankDate) <= toDate);

  // 2. Calculate opening book balance at fromDate
  const branchResolved = await resolveReportBranchFilter(companyId, query);
  const initialBal = getLedgerOpeningForScope(bankLedger, branchResolved).signed;
  const brsBranchFilter = branchResolved.isFiltered ? { branch: { $in: branchResolved.branchIds } } : {};

  const priorVouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    date: { $lt: fromDate },
    'entries.ledger': bId,
    ...brsBranchFilter,
  })
    .select('entries date')
    .lean();

  let priorDebit = 0;
  let priorCredit = 0;
  const priorOpenVoucherIds = new Set();
  for (const v of priorVouchers) {
    for (const e of v.entries) {
      if ((e.ledger?._id || e.ledger).toString() === bId.toString()) {
        if (e.type === 'Dr') priorDebit += Number(e.amount) || 0;
        else priorCredit += Number(e.amount) || 0;
        if (!isClearedByToDate(reconMap.get(`${v._id}_${e._id}`))) priorOpenVoucherIds.add(v._id);
      }
    }
  }

  const periodOpeningBalance = Math.round((initialBal + priorDebit - priorCredit) * 100) / 100;

  // 3. Posted vouchers of the period, plus older ones the bank has still not cleared
  const vouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    $or: [{ date: { $gte: fromDate, $lte: toDate } }, { _id: { $in: [...priorOpenVoucherIds] } }],
    'entries.ledger': bId,
    ...brsBranchFilter,
  })
    .populate('voucherType', 'name category')
    .populate('entries.ledger', 'name code accountType')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  const rawTransactions = [];
  let periodDebit = 0;
  let periodCredit = 0;
  let chequesIssuedNotPresented = 0; // Unreconciled credits (Payments)
  let chequesIssuedCount = 0;
  let depositsNotCredited = 0; // Unreconciled debits (Receipts)
  let depositsCount = 0;
  let reconciledCount = 0;
  let unreconciledCount = 0;

  for (const v of vouchers) {
    const counterParticulars = formatLedgerParticulars(v, bId);
    const isBroughtForward = new Date(v.date) < fromDate;

    for (const e of v.entries) {
      const eLedgerId = (e.ledger?._id || e.ledger).toString();
      if (eLedgerId !== bId.toString()) continue;

      const amt = Number(e.amount) || 0;
      const key = `${v._id.toString()}_${e._id.toString()}`;
      const recon = reconMap.get(key);

      const isReconciled = isClearedByToDate(recon);
      if (isBroughtForward && isReconciled) continue;

      if (e.type === 'Dr') {
        if (!isBroughtForward) periodDebit += amt;
        if (!isReconciled) {
          depositsNotCredited += amt;
          depositsCount++;
        }
      } else {
        if (!isBroughtForward) periodCredit += amt;
        if (!isReconciled) {
          chequesIssuedNotPresented += amt;
          chequesIssuedCount++;
        }
      }

      if (isReconciled) {
        reconciledCount++;
      } else {
        unreconciledCount++;
      }

      const txItem = {
        id: recon ? recon._id.toString() : `temp_${key}`,
        key,
        voucherId: v._id,
        voucherEntryId: e._id,
        voucherNumber: v.voucherNumber,
        voucherType: v.voucherType?.name || 'Voucher',
        voucherCategory: v.voucherType?.category || 'General',
        voucherDate: v.date,
        instrumentNumber: v.referenceNumber || '',
        instrumentDate: v.referenceDate || null,
        particulars: counterParticulars.particulars,
        narration: e.narration || v.narration || '',
        amount: amt,
        type: e.type,
        debit: e.type === 'Dr' ? amt : 0,
        credit: e.type === 'Cr' ? amt : 0,
        status: isReconciled ? 'reconciled' : 'unreconciled',
        isBroughtForward,
        clearedOn: recon?.status === 'reconciled' ? recon.bankDate : null,
        bankDate: isReconciled ? recon.bankDate : null,
        reconciledAt: isReconciled ? recon.reconciledAt : null,
        reconciledBy: isReconciled ? recon.reconciledBy : null,
        matchedStatementEntry: isReconciled ? recon.matchedStatementEntry : null,
        matchType: isReconciled ? recon.matchType : '',
        remarks: recon ? recon.remarks : '',
        auditTrail: recon ? recon.auditTrail || [] : [],
      };

      rawTransactions.push(txItem);
    }
  }

  const bookClosingBalance = Math.round((periodOpeningBalance + periodDebit - periodCredit) * 100) / 100;
  chequesIssuedNotPresented = Math.round(chequesIssuedNotPresented * 100) / 100;
  depositsNotCredited = Math.round(depositsNotCredited * 100) / 100;

  // BRS Equation:
  // Bank Balance = Book Balance + Cheques issued but not presented - Deposits not yet credited
  const bankStatementBalanceCalculated =
    Math.round((bookClosingBalance + chequesIssuedNotPresented - depositsNotCredited) * 100) / 100;

  // Latest statement that had started by toDate; its balance is taken back to toDate
  const latestStatement = await BankStatement.findOne({
    company: compId,
    bankLedger: bId,
    closingBalance: { $ne: null },
    statementFromDate: { $lte: toDate },
  })
    .sort({ statementToDate: -1, createdAt: -1 })
    .select('fileName closingBalance statementToDate totalRows reconciledRows')
    .lean();

  let actualStatementBalance = null;
  if (latestStatement) {
    const laterRows = await BankStatementEntry.find({ statement: latestStatement._id, date: { $gt: toDate } })
      .select('amount type')
      .lean();
    actualStatementBalance = roundMoney(
      laterRows.reduce((sum, r) => sum - (r.type === 'Cr' ? r.amount : -r.amount), latestStatement.closingBalance)
    );
  }

  const difference = actualStatementBalance !== null
    ? Math.round(Math.abs(actualStatementBalance - bankStatementBalanceCalculated) * 100) / 100
    : 0;

  // Filter transactions by requested status and search
  let filteredTransactions = rawTransactions;
  if (status === 'unreconciled') {
    filteredTransactions = filteredTransactions.filter((t) => t.status === 'unreconciled');
  } else if (status === 'reconciled') {
    filteredTransactions = filteredTransactions.filter((t) => t.status === 'reconciled');
  }

  if (search && search.trim()) {
    const s = search.trim().toLowerCase();
    filteredTransactions = filteredTransactions.filter(
      (t) =>
        t.voucherNumber.toLowerCase().includes(s) ||
        t.instrumentNumber.toLowerCase().includes(s) ||
        t.particulars.toLowerCase().includes(s) ||
        t.narration.toLowerCase().includes(s)
    );
  }

  return {
    bankLedger: {
      _id: bankLedger._id,
      name: bankLedger.name,
      code: bankLedger.code,
      accountType: bankLedger.accountType,
      bankingDetails: bankLedger.bankingDetails,
      group: bankLedger.group,
    },
    period: {
      fromDate,
      toDate,
    },
    summary: {
      openingBalance: periodOpeningBalance,
      totalDebit: Math.round(periodDebit * 100) / 100,
      totalCredit: Math.round(periodCredit * 100) / 100,
      bookBalance: bookClosingBalance,
      chequesIssuedNotPresented,
      chequesIssuedCount,
      depositsNotCredited,
      depositsCount,
      bankStatementBalanceCalculated,
      actualStatementBalance,
      difference,
      isBalanced: actualStatementBalance !== null ? difference === 0 : true,
      totalTransactions: rawTransactions.length,
      reconciledCount,
      unreconciledCount,
      reconciliationPercentage: rawTransactions.length > 0
        ? Math.round((reconciledCount / rawTransactions.length) * 10000) / 100
        : 100,
      latestStatement,
    },
    transactions: filteredTransactions,
  };
}

/**
 * 2. Bank Reconciliation: Mark transactions as reconciled
 */
export async function reconcileTransactions(companyId, data, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => reconcileTransactionsLocked(companyId, data, userId, scope));
}

async function reconcileTransactionsLocked(companyId, data, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { items = [] } = data;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('No items provided for reconciliation.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Every row is checked before the first one is saved
  const checked = [];

  for (const item of items) {
    const { voucherId, voucherEntryId, bankDate, remarks } = item || {};
    const vId = requireId(voucherId, 'voucher');
    const veId = requireId(voucherEntryId, 'voucher row');
    if (!bankDate) throw bankingError('Bank date is required.');
    const bDate = new Date(bankDate);

    if (isNaN(bDate.getTime())) {
      const err = new Error('Invalid Bank Date format.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    // Verify voucher exists and is posted
    const voucher = await Voucher.findOne({
      _id: vId,
      company: compId,
      status: 'posted',
    }).populate('voucherType', 'name category').lean();

    const entry = voucher?.entries.find((e) => e._id.toString() === veId.toString());
    if (!entry) throw bankingError('Posted voucher not found. It may have been cancelled.', 'NOT_FOUND', 404);
    assertVoucherInScope(voucher, scope);

    const bankLedgerId = entry.ledger?._id || entry.ledger;
    await requireBankLedger(compId, bankLedgerId);

    const bankDay = bDate.toISOString().slice(0, 10);
    if (bankDay < new Date(voucher.date).toISOString().slice(0, 10)) {
      throw bankingError(`Bank date of ${voucher.voucherNumber} cannot be before its voucher date.`, 'INVALID_BANK_DATE');
    }
    if (bankDay > new Date(Date.now() + DAY_MS).toISOString().slice(0, 10)) {
      throw bankingError(`Bank date of ${voucher.voucherNumber} cannot be in the future.`, 'INVALID_BANK_DATE');
    }

    // Check existing reconciliation
    const recon = await BankReconciliation.findOne({
      company: compId,
      bankLedger: bankLedgerId,
      voucher: vId,
      voucherEntryId: veId,
    });
    if (
      recon?.status === 'reconciled' &&
      recon.matchedStatementEntry &&
      recon.bankDate?.toISOString().slice(0, 10) !== bankDay
    ) {
      throw bankingError(
        `${voucher.voucherNumber} is already matched with a bank statement row. Unmatch it before changing its bank date.`,
        'ALREADY_MATCHED',
        409
      );
    }

    checked.push({ vId, veId, bDate, remarks, voucher, entry, bankLedgerId, recon });
  }

  const results = [];

  for (const item of checked) {
    const { vId, veId, bDate, remarks, voucher, entry, bankLedgerId } = item;
    let { recon } = item;

    const previousBankDate = recon?.bankDate || null;
    const counterPart = formatLedgerParticulars(voucher, bankLedgerId);

    const auditEntry = {
      action: 'reconciled',
      performedBy: userId,
      performedAt: new Date(),
      previousBankDate,
      newBankDate: bDate,
      remarks: remarks || 'Reconciled manually',
    };

    if (!recon) {
      recon = new BankReconciliation({
        company: compId,
        bankLedger: bankLedgerId,
        voucher: vId,
        voucherEntryId: veId,
        voucherNumber: voucher.voucherNumber,
        voucherDate: voucher.date,
        voucherType: voucher.voucherType?._id || null,
        instrumentNumber: voucher.referenceNumber || '',
        instrumentDate: voucher.referenceDate || null,
        amount: Number(entry.amount) || 0,
        entryType: entry.type,
        particulars: counterPart.particulars,
        narration: entry.narration || voucher.narration || '',
        status: 'reconciled',
        bankDate: bDate,
        reconciledAt: new Date(),
        reconciledBy: userId,
        matchType: 'manual',
        remarks: remarks || '',
        auditTrail: [auditEntry],
      });
    } else {
      recon.status = 'reconciled';
      recon.bankDate = bDate;
      recon.reconciledAt = new Date();
      recon.reconciledBy = userId;
      if (remarks !== undefined) recon.remarks = remarks;
      recon.auditTrail.push(auditEntry);
    }

    await recon.save();
    results.push(recon);
  }

  return {
    success: true,
    count: results.length,
    reconciledItems: results,
  };
}

/**
 * 2. Bank Reconciliation: Unmatch / reverse reconciliation
 */
export async function unmatchTransaction(companyId, data, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => unmatchTransactionLocked(companyId, data, userId, scope));
}

async function unmatchTransactionLocked(companyId, data, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { voucherId, voucherEntryId, reason = 'Reconciliation reversed' } = data;

  if (!voucherId || !voucherEntryId) {
    const err = new Error('Voucher ID and Voucher Entry ID are required to unmatch.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const vId = requireId(voucherId, 'voucher');
  const veId = requireId(voucherEntryId, 'voucher row');

  const recon = await BankReconciliation.findOne({
    company: compId,
    voucher: vId,
    voucherEntryId: veId,
  });

  if (!recon) {
    const err = new Error('Reconciliation record not found for this transaction.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const voucher = await Voucher.findOne({ _id: vId, company: compId }).select('branch').lean();
  if (voucher) assertVoucherInScope(voucher, scope);
  if (recon.status !== 'reconciled' && !recon.matchedStatementEntry) {
    throw bankingError('This transaction is not reconciled.', 'NOT_RECONCILED', 409);
  }

  const prevBankDate = recon.bankDate;

  // If this reconciliation was linked to a statement entry, unmatch that statement entry too
  if (recon.matchedStatementEntry) {
    const releasedEntry = await BankStatementEntry.findOneAndUpdate(
      { _id: recon.matchedStatementEntry, company: compId },
      {
        status: 'unmatched',
        matchedVoucher: null,
        matchedEntryId: null,
        matchedBankReconciliation: null,
        matchedAt: null,
        matchedBy: null,
        matchType: '',
      }
    );
    await refreshStatementCounts(releasedEntry?.statement);
  }

  recon.status = 'unreconciled';
  recon.bankDate = null;
  recon.matchedStatementEntry = null;
  recon.matchType = '';
  recon.reconciledAt = null;

  recon.auditTrail.push({
    action: 'unreconciled',
    performedBy: userId,
    performedAt: new Date(),
    previousBankDate: prevBankDate,
    newBankDate: null,
    remarks: reason,
  });

  await recon.save();

  return {
    success: true,
    message: 'Transaction reconciliation reversed successfully.',
    reconciliation: recon,
  };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function calendarDate(year, month, day) {
  const d = new Date(year, month, day);
  return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day ? d : null;
}

/**
 * Reads a statement date: DD/MM/YYYY, DD-MM-YY, 05-Jun-2026, YYYY-MM-DD or ISO, with an
 * optional time after it. Returns null for anything else, including dates that do not exist.
 */
export function parseBankDate(rawDateStr) {
  if (!rawDateStr) return null;
  if (rawDateStr instanceof Date) return isNaN(rawDateStr.getTime()) ? null : rawDateStr;
  const str = String(rawDateStr).trim().replace(/[T\s]+\d{1,2}:\d{2}.*$/i, '');
  const fullYear = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));

  const ddmmyyyy = str.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/);
  if (ddmmyyyy) return calendarDate(fullYear(ddmmyyyy[3]), Number(ddmmyyyy[2]) - 1, Number(ddmmyyyy[1]));

  const yyyymmdd = str.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})$/);
  if (yyyymmdd) return calendarDate(Number(yyyymmdd[1]), Number(yyyymmdd[2]) - 1, Number(yyyymmdd[3]));

  const ddMonyyyy = str.match(/^(\d{1,2})[\s/\-.]*([a-z]{3})[a-z]*[\s/\-.,]*(\d{4}|\d{2})$/i);
  if (ddMonyyyy) {
    const month = MONTHS.indexOf(ddMonyyyy[2].toLowerCase());
    return month < 0 ? null : calendarDate(fullYear(ddMonyyyy[3]), month, Number(ddMonyyyy[1]));
  }

  return null;
}

/**
 * 3. Bank Statement Import: Parse and preview CSV rows before importing
 */
export function parseCsvRows(csvString) {
  const text = String(csvString).replace(/^\uFEFF/, '');
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;

  const endField = () => {
    record.push(field.trim());
    field = '';
  };
  const endRecord = () => {
    endField();
    if (record.some((value) => value !== '')) records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else inQuotes = false;
    } else if (c === '"' && field.trim() === '') {
      field = '';
      inQuotes = true;
    } else if (c === ',') endField();
    else if (c === '\n') endRecord();
    else if (c !== '\r') field += c;
  }
  if (inQuotes) throw bankingError('The CSV file has a quotation mark that is never closed.', 'INVALID_CSV');
  endRecord();

  if (records.length < 2) {
    throw bankingError('CSV content must contain at least a header row and one data row.', 'INVALID_CSV');
  }

  const headers = records[0];
  const rows = records.slice(1).map((vals) =>
    Object.fromEntries(headers.map((h, idx) => [h, vals[idx] !== undefined ? vals[idx] : '']))
  );

  return { headers, rows };
}

/** Reads "1,250.50", "(500)", "15,000.00 Cr", "Rs. 500"; `amount` is NaN when it is not an amount. */
function readStatementAmount(value) {
  if (typeof value !== 'string') return { amount: parseMoney(value), side: '' };
  let text = value.trim();
  const side = (text.match(/(cr|dr)\.?$/i)?.[1] || '').toUpperCase();
  text = text
    .replace(/(cr|dr)\.?$/i, '')
    .replace(/^(inr|rs\.?)/i, '')
    .trim();
  if (/^-*$/.test(text) || /^(nil|n\/?a)$/i.test(text)) return { amount: 0, side };
  if (/^\(.*\)$/.test(text)) text = `-${text.slice(1, -1)}`;
  return { amount: parseMoney(text), side };
}

function parseStatementRow(r, columnMapping) {
  const cell = (fallback, ...keys) => {
    const mapped = keys.map((k) => columnMapping[k]).find((v) => v !== undefined && v !== null);
    const value = r[mapped ?? fallback];
    return value === undefined || value === null ? '' : value;
  };

  const rawDate = cell('Date', 'date');
  const date = parseBankDate(rawDate);
  if (!date) return { problem: `Invalid or missing date: "${rawDate}"` };
  if (date.getTime() > Date.now() + DAY_MS) return { problem: `Date "${rawDate}" is in the future.` };

  const narration = String(cell('Description', 'narration', 'description')).trim();
  const referenceNumber = String(cell('Reference', 'referenceNumber', 'chequeNumber')).trim();
  if (narration.length > 1000) return { problem: 'Description is longer than 1000 characters.' };
  if (referenceNumber.length > 100) return { problem: 'Reference is longer than 100 characters.' };

  const rawWithdrawal = cell('Debit', 'withdrawal', 'debit');
  const rawDeposit = cell('Credit', 'deposit', 'credit');
  let withdrawal = Math.abs(readStatementAmount(rawWithdrawal).amount);
  let deposit = readStatementAmount(rawDeposit).amount;
  if (Number.isNaN(withdrawal)) return { problem: `"${rawWithdrawal}" is not a valid withdrawal amount.` };
  if (Number.isNaN(deposit)) return { problem: `"${rawDeposit}" is not a valid deposit amount.` };
  if (deposit < 0) return { problem: `Deposit "${rawDeposit}" is negative.` };

  const amountColumn = columnMapping.amount || columnMapping.transactionAmount;
  if (!withdrawal && !deposit && amountColumn) {
    const { amount, side } = readStatementAmount(r[amountColumn] ?? '');
    if (Number.isNaN(amount)) return { problem: `"${r[amountColumn]}" is not a valid amount.` };
    const type = String(r[columnMapping.type || columnMapping.transactionType || columnMapping.drCr] ?? '')
      .trim()
      .toUpperCase() || side;
    if (type.startsWith('CR') || type.startsWith('DEP') || type === '+') deposit = Math.abs(amount);
    else if (type.startsWith('DR') || type.startsWith('WITH') || type === '-' || type.startsWith('DEB') || amount < 0) {
      withdrawal = Math.abs(amount);
    } else deposit = amount;
  }

  withdrawal = roundMoney(withdrawal);
  deposit = roundMoney(deposit);
  if (withdrawal && deposit) return { problem: 'Row has both a withdrawal and a deposit amount.' };
  if (!withdrawal && !deposit) return { problem: 'Row has neither debit nor credit amount.' };
  if (Math.max(withdrawal, deposit) > MAX_MONEY) return { problem: 'Amount is too large.' };

  const rawBalance = cell('Balance', 'balance');
  let balance = null;
  if (!/^-*$/.test(String(rawBalance).trim())) {
    const read = readStatementAmount(rawBalance);
    if (Number.isNaN(read.amount)) return { problem: `"${rawBalance}" is not a valid balance.` };
    balance = roundMoney(read.side === 'DR' ? -Math.abs(read.amount) : read.amount);
  }

  return {
    row: {
      date,
      narration,
      referenceNumber,
      withdrawal,
      deposit,
      amount: deposit || withdrawal,
      type: deposit ? 'Cr' : 'Dr', // Dr = bank withdrawal; Cr = bank deposit
      balance,
    },
  };
}

/** Splits the file into usable rows, rows that already exist, and rows that cannot be read. */
async function readStatementRows(compId, bankLedgerId, rows, columnMapping) {
  const valid = [];
  const invalid = [];
  rows.forEach((r, idx) => {
    const rowNumber = idx + 1;
    if (!r || typeof r !== 'object') {
      invalid.push({ rowNumber, message: 'Row is empty.' });
      return;
    }
    if (Object.values(r).every((v) => v === null || v === undefined || String(v).trim() === '')) return;
    const { row, problem } = parseStatementRow(r, columnMapping || {});
    if (problem) invalid.push({ rowNumber, message: problem });
    else valid.push({ rowNumber, ...row });
  });

  const keyOf = (e) => [new Date(e.date).getTime(), e.amount, e.type, e.referenceNumber || ''].join('|');
  const alreadyImported = new Map();
  if (valid.length > 0) {
    const existing = await BankStatementEntry.find({
      company: compId,
      bankLedger: bankLedgerId,
      date: { $in: [...new Set(valid.map((e) => e.date.getTime()))].map((t) => new Date(t)) },
    })
      .select('date amount type referenceNumber')
      .lean();
    for (const e of existing) alreadyImported.set(keyOf(e), (alreadyImported.get(keyOf(e)) || 0) + 1);
  }

  // Two equal withdrawals on one day are both real: only as many rows as already exist are duplicates
  const fresh = [];
  const duplicates = [];
  for (const e of valid) {
    const count = alreadyImported.get(keyOf(e)) || 0;
    if (count > 0) {
      alreadyImported.set(keyOf(e), count - 1);
      duplicates.push(e);
    } else fresh.push(e);
  }

  return { valid, fresh, duplicates, invalid };
}

/** Balance before the first and after the last transaction, for oldest-first and newest-first files. */
function resolveStatementBalances(rows) {
  const signed = (r) => (r.type === 'Cr' ? r.amount : -r.amount);
  const follows = (older, newer) =>
    older.balance !== null &&
    newer.balance !== null &&
    Math.abs(older.balance + signed(newer) - newer.balance) < 0.01;

  const first = rows[0];
  const last = rows[rows.length - 1];
  const sameDay = first.date.getTime() === last.date.getTime();
  const newestFirst = sameDay
    ? rows.length > 1 && follows(rows[1], first) && !follows(first, rows[1])
    : first.date > last.date;
  const ordered = newestFirst ? [...rows].reverse() : rows;

  const withBalance = ordered.filter((r) => r.balance !== null);
  if (withBalance.length === 0) return { openingBalance: null, closingBalance: null };
  const firstKnown = ordered.indexOf(withBalance[0]);
  const lastKnown = ordered.lastIndexOf(withBalance[withBalance.length - 1]);
  const total = (list) => list.reduce((sum, r) => sum + signed(r), 0);
  return {
    openingBalance: roundMoney(ordered[firstKnown].balance - total(ordered.slice(0, firstKnown + 1))),
    closingBalance: roundMoney(ordered[lastKnown].balance + total(ordered.slice(lastKnown + 1))),
  };
}

/**
 * 3. Bank Statement Import: Validate rows and check for duplicates prior to persisting
 */
export async function validateStatementRows(companyId, data, scope = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, rows = [], columnMapping = {} } = data;
  if (!Array.isArray(rows)) throw bankingError('No rows provided for bank statement import.');

  const bankLedger = await requireBankLedger(compId, bankLedgerId, scope);
  const { fresh, duplicates, invalid } = await readStatementRows(compId, bankLedger._id, rows, columnMapping);

  return {
    totalRows: rows.length,
    validCount: fresh.length,
    duplicateCount: duplicates.length,
    invalidCount: invalid.length,
    duplicates: duplicates.map(({ rowNumber, date, amount, type, referenceNumber, narration }) => ({
      rowNumber,
      date,
      amount,
      type,
      referenceNumber,
      narration,
    })),
    warnings: invalid.slice(0, 20),
    sampleParsed: fresh.slice(0, 15),
  };
}

/**
 * 3. Bank Statement Import: Save imported statement and entries
 */
export async function importBankStatement(companyId, data, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => importBankStatementLocked(companyId, data, userId, scope));
}

async function importBankStatementLocked(companyId, data, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, rows = [], columnMapping = {}, duplicateCheck = true } = data;
  const fileName = String(data.fileName || 'bank_statement.csv').trim().slice(0, 255);
  const notes = String(data.notes || '').trim();

  if (!Array.isArray(rows) || rows.length === 0) {
    throw bankingError('No rows provided for bank statement import.');
  }
  if (notes.length > 1000) throw bankingError('Notes cannot be longer than 1000 characters.');

  const bId = (await requireBankLedger(compId, bankLedgerId, scope))._id;
  const { valid, fresh, duplicates, invalid } = await readStatementRows(compId, bId, rows, columnMapping);
  const newRows = duplicateCheck ? fresh : valid;
  const duplicateEntries = duplicateCheck
    ? duplicates.map((e) => ({
        rowNum: e.rowNumber,
        date: e.date,
        amount: e.amount,
        type: e.type,
        referenceNumber: e.referenceNumber,
      }))
    : [];

  if (newRows.length === 0) {
    const firstProblem = invalid[0] ? ` Row ${invalid[0].rowNumber}: ${invalid[0].message}` : '';
    throw bankingError(
      (duplicateEntries.length > 0
        ? `All ${duplicateEntries.length} statement rows were skipped as duplicates.`
        : 'No valid transaction rows found in the imported statement.') + firstProblem,
      'NO_VALID_ROWS'
    );
  }

  const times = valid.map((e) => e.date.getTime());
  const statement = new BankStatement({
    company: compId,
    bankLedger: bId,
    fileName,
    statementFromDate: new Date(Math.min(...times)),
    statementToDate: new Date(Math.max(...times)),
    ...resolveStatementBalances(valid),
    totalRows: rows.length,
    reconciledRows: 0,
    unreconciledRows: newRows.length,
    importedBy: userId,
    notes,
  });
  await statement.save();

  let insertedEntries;
  try {
    insertedEntries = await BankStatementEntry.insertMany(
      newRows.map((e) => ({ ...e, company: compId, bankLedger: bId, statement: statement._id, status: 'unmatched' }))
    );
  } catch (err) {
    await BankStatementEntry.deleteMany({ statement: statement._id });
    await BankStatement.deleteOne({ _id: statement._id });
    throw err;
  }

  return {
    statement,
    importedCount: insertedEntries.length,
    skippedDuplicatesCount: duplicateEntries.length,
    duplicates: duplicateEntries,
    invalidCount: invalid.length,
    invalidRows: invalid.slice(0, 20),
  };
}

/**
 * 3. Auto-Matching: Match unreconciled book transactions with unmatched statement entries
 */
export async function autoMatchBankStatement(companyId, data, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => autoMatchBankStatementLocked(companyId, data, userId, scope));
}

async function autoMatchBankStatementLocked(companyId, data, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, statementId } = data;
  const maxDaysDiff = Number(data.maxDaysDiff ?? 15);
  if (!Number.isFinite(maxDaysDiff) || maxDaysDiff < 0 || maxDaysDiff > 366) {
    throw bankingError('Maximum days difference must be between 0 and 366.');
  }

  const bId = (await requireBankLedger(compId, bankLedgerId, scope))._id;

  // Unmatched statement entries query
  const stmtFilter = {
    company: compId,
    bankLedger: bId,
    status: 'unmatched',
  };
  if (statementId) {
    stmtFilter.statement = requireId(statementId, 'statement');
  }

  const statementEntries = await BankStatementEntry.find(stmtFilter)
    .sort({ date: 1 })
    .lean();

  if (statementEntries.length === 0) {
    return { matchedCount: 0, matchedPairs: [] };
  }

  // Fetch all posted vouchers for this bank ledger
  const vouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    'entries.ledger': bId,
    ...(scope?.isFiltered ? { branch: { $in: scope.branchIds } } : {}),
  })
    .populate('voucherType', 'name category')
    .sort({ date: 1 })
    .lean();

  // Fetch already reconciled records
  const existingRecons = await BankReconciliation.find({
    company: compId,
    bankLedger: bId,
    status: 'reconciled',
  }).lean();

  const reconciledKeys = new Set(
    existingRecons.map((r) => `${r.voucher.toString()}_${r.voucherEntryId.toString()}`)
  );

  // Also exclude vouchers already matched in BankStatementEntry
  const alreadyMatchedEntries = await BankStatementEntry.find({
    company: compId,
    bankLedger: bId,
    status: { $in: ['matched', 'partially_matched'] },
    matchedVoucher: { $ne: null },
    matchedEntryId: { $ne: null },
  })
    .select('matchedVoucher matchedEntryId')
    .lean();

  for (const ame of alreadyMatchedEntries) {
    reconciledKeys.add(`${ame.matchedVoucher.toString()}_${ame.matchedEntryId.toString()}`);
  }

  // Collect unreconciled book entries
  const unreconciledBookEntries = [];
  for (const v of vouchers) {
    for (const e of v.entries) {
      if ((e.ledger?._id || e.ledger).toString() !== bId.toString()) continue;
      const key = `${v._id.toString()}_${e._id.toString()}`;
      if (reconciledKeys.has(key)) continue;

      unreconciledBookEntries.push({
        key,
        voucherId: v._id,
        voucherEntryId: e._id,
        voucherNumber: v.voucherNumber,
        voucherDate: v.date,
        voucherType: v.voucherType,
        instrumentNumber: (v.referenceNumber || '').trim(),
        instrumentDate: v.referenceDate || null,
        amount: Number(e.amount) || 0,
        entryType: e.type, // 'Dr' = Receipt/Deposit, 'Cr' = Payment/Withdrawal
        narration: e.narration || v.narration || '',
        particulars: formatLedgerParticulars(v, bId).particulars,
      });
    }
  }

  const matchedPairs = [];
  const matchedStmtIds = new Set();
  const matchedBookKeys = new Set();

  // PASS 1: Exact Amount + Exact Reference/Cheque Number (within maxDaysDiff)
  for (const s of statementEntries) {
    if (matchedStmtIds.has(s._id.toString())) continue;
    if (!s.referenceNumber) continue;

    // Mapping:
    // Stmt Deposit ('Cr') <=> Book Receipt ('Dr')
    // Stmt Withdrawal ('Dr') <=> Book Payment ('Cr')
    const expectedBookType = s.type === 'Cr' ? 'Dr' : 'Cr';

    const match = unreconciledBookEntries.find((b) => {
      if (matchedBookKeys.has(b.key)) return false;
      if (b.entryType !== expectedBookType) return false;
      if (Math.abs(b.amount - s.amount) > 0.01) return false;

      // Match reference number case-insensitively
      const sRef = s.referenceNumber.toLowerCase();
      const bRef = (b.instrumentNumber || '').toLowerCase();
      if (!bRef || sRef !== bRef) return false;

      // Date check
      const diffDays = Math.abs(s.date.getTime() - b.voucherDate.getTime()) / (1000 * 3600 * 24);
      return diffDays <= maxDaysDiff;
    });

    if (match) {
      matchedStmtIds.add(s._id.toString());
      matchedBookKeys.add(match.key);
      matchedPairs.push({ stmt: s, book: match, matchType: 'statement_exact' });
    }
  }

  // PASS 2: Exact Amount + Exact Date
  for (const s of statementEntries) {
    if (matchedStmtIds.has(s._id.toString())) continue;

    const expectedBookType = s.type === 'Cr' ? 'Dr' : 'Cr';

    const match = unreconciledBookEntries.find((b) => {
      if (matchedBookKeys.has(b.key)) return false;
      if (b.entryType !== expectedBookType) return false;
      if (Math.abs(b.amount - s.amount) > 0.01) return false;

      // Exact same calendar date
      const sDateStr = s.date.toISOString().slice(0, 10);
      const bDateStr = b.voucherDate.toISOString().slice(0, 10);
      return sDateStr === bDateStr;
    });

    if (match) {
      matchedStmtIds.add(s._id.toString());
      matchedBookKeys.add(match.key);
      matchedPairs.push({ stmt: s, book: match, matchType: 'statement_fuzzy' });
    }
  }

  // PASS 3: Exact Amount + Date within maxDaysDiff
  for (const s of statementEntries) {
    if (matchedStmtIds.has(s._id.toString())) continue;

    const expectedBookType = s.type === 'Cr' ? 'Dr' : 'Cr';

    const match = unreconciledBookEntries.find((b) => {
      if (matchedBookKeys.has(b.key)) return false;
      if (b.entryType !== expectedBookType) return false;
      if (Math.abs(b.amount - s.amount) > 0.01) return false;

      const diffDays = Math.abs(s.date.getTime() - b.voucherDate.getTime()) / (1000 * 3600 * 24);
      return diffDays <= maxDaysDiff;
    });

    if (match) {
      matchedStmtIds.add(s._id.toString());
      matchedBookKeys.add(match.key);
      matchedPairs.push({ stmt: s, book: match, matchType: 'statement_fuzzy' });
    }
  }

  // Apply all matched pairs
  for (const pair of matchedPairs) {
    const { stmt, book, matchType } = pair;

    // 1. Update Statement Entry
    await BankStatementEntry.findByIdAndUpdate(stmt._id, {
      status: 'matched',
      matchedVoucher: book.voucherId,
      matchedEntryId: book.voucherEntryId,
      matchedAt: new Date(),
      matchedBy: userId,
      matchType,
      matchRemarks: `Auto-matched with voucher ${book.voucherNumber}`,
    });

    // 2. Upsert BankReconciliation
    let recon = await BankReconciliation.findOne({
      company: compId,
      bankLedger: bId,
      voucher: book.voucherId,
      voucherEntryId: book.voucherEntryId,
    });

    const auditEntry = {
      action: 'statement_matched',
      performedBy: userId,
      performedAt: new Date(),
      previousBankDate: recon?.bankDate || null,
      newBankDate: stmt.date,
      remarks: `Auto-matched (${matchType}) with statement row ref: ${stmt.referenceNumber || 'N/A'}`,
    };

    if (!recon) {
      recon = new BankReconciliation({
        company: compId,
        bankLedger: bId,
        voucher: book.voucherId,
        voucherEntryId: book.voucherEntryId,
        voucherNumber: book.voucherNumber,
        voucherDate: book.voucherDate,
        voucherType: book.voucherType?._id || null,
        instrumentNumber: book.instrumentNumber,
        instrumentDate: book.instrumentDate,
        amount: book.amount,
        entryType: book.entryType,
        particulars: book.particulars,
        narration: book.narration,
        status: 'reconciled',
        bankDate: stmt.date,
        reconciledAt: new Date(),
        reconciledBy: userId,
        matchedStatementEntry: stmt._id,
        matchType,
        remarks: `Auto-matched with statement`,
        auditTrail: [auditEntry],
      });
    } else {
      recon.status = 'reconciled';
      recon.bankDate = stmt.date;
      recon.matchedStatementEntry = stmt._id;
      recon.matchType = matchType;
      recon.reconciledAt = new Date();
      recon.reconciledBy = userId;
      recon.auditTrail.push(auditEntry);
    }

    await recon.save();

    // Link recon to stmt
    await BankStatementEntry.findByIdAndUpdate(stmt._id, {
      matchedBankReconciliation: recon._id,
    });
  }

  // Update Statement Header reconciled counts for all affected statements
  const affectedStatementIds = [
    ...new Set(statementEntries.map((s) => s.statement?.toString()).filter(Boolean)),
  ];
  if (statementId) {
    affectedStatementIds.push(statementId.toString());
  }

  for (const sIdStr of [...new Set(affectedStatementIds)]) {
    const sId = new mongoose.Types.ObjectId(sIdStr);
    const recCount = await BankStatementEntry.countDocuments({
      statement: sId,
      status: { $in: ['matched', 'partially_matched'] },
    });
    const unrecCount = await BankStatementEntry.countDocuments({
      statement: sId,
      status: 'unmatched',
    });
    await BankStatement.findByIdAndUpdate(sId, {
      reconciledRows: recCount,
      unreconciledRows: unrecCount,
    });
  }

  return {
    matchedCount: matchedPairs.length,
    matchedPairs: matchedPairs.map((p) => ({
      statementEntryId: p.stmt._id,
      voucherNumber: p.book.voucherNumber,
      amount: p.book.amount,
      bankDate: p.stmt.date,
      matchType: p.matchType,
    })),
  };
}

async function getBankLedgerIdsInScope(compId, scope) {
  return Ledger.find({ company: compId, branch: { $in: [null, ...scope.branchIds] } }).distinct('_id');
}

/**
 * 3. Bank Statement Import: Get statement batches (Batch Import History)
 */
export async function getBankStatements(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, search, _branchScope: scope = null } = query;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.max(1, parseInt(query.limit, 10) || 50);

  const filter = { company: compId };
  if (bankLedgerId && mongoose.Types.ObjectId.isValid(bankLedgerId)) {
    filter.bankLedger = (await requireBankLedger(compId, bankLedgerId, scope))._id;
  } else if (scope?.isFiltered) {
    filter.bankLedger = { $in: await getBankLedgerIdsInScope(compId, scope) };
  }
  const safeSearch = escapeRegex(search);
  if (safeSearch) {
    const sRegex = new RegExp(safeSearch, 'i');
    filter.$or = [{ fileName: sRegex }, { notes: sRegex }];
  }

  const skip = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));
  const statements = await BankStatement.find(filter)
    .populate('bankLedger', 'name code bankingDetails')
    .populate('importedBy', 'name email username')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(Math.max(1, Number(limit)))
    .lean();

  const total = await BankStatement.countDocuments(filter);

  // Compute dynamic live counts
  const enriched = await Promise.all(
    statements.map(async (stmt) => {
      const [matchedCount, partiallyMatchedCount, unmatchedCount, totalCount] = await Promise.all([
        BankStatementEntry.countDocuments({ statement: stmt._id, status: 'matched' }),
        BankStatementEntry.countDocuments({ statement: stmt._id, status: 'partially_matched' }),
        BankStatementEntry.countDocuments({ statement: stmt._id, status: 'unmatched' }),
        BankStatementEntry.countDocuments({ statement: stmt._id }),
      ]);

      return {
        ...stmt,
        matchedRows: matchedCount + partiallyMatchedCount,
        partiallyMatchedRows: partiallyMatchedCount,
        unreconciledRows: unmatchedCount,
        totalRows: totalCount || stmt.totalRows,
      };
    })
  );

  return {
    statements: enriched,
    total,
    page: Number(page),
    limit: Number(limit),
  };
}

/**
 * 3. Bank Statement Import: Get statement transaction rows with matching filters & status
 */
export async function getBankStatementEntries(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    statementId,
    bankLedgerId,
    status = 'all', // 'all' | 'matched' | 'unmatched' | 'partially_matched'
    search,
    fromDate,
    toDate,
    _branchScope: scope = null,
  } = query;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.max(1, parseInt(query.limit, 10) || 100);

  const filter = { company: compId };

  if (statementId && mongoose.Types.ObjectId.isValid(statementId)) {
    filter.statement = new mongoose.Types.ObjectId(statementId);
  }
  if (bankLedgerId && mongoose.Types.ObjectId.isValid(bankLedgerId)) {
    filter.bankLedger = (await requireBankLedger(compId, bankLedgerId, scope))._id;
  } else if (scope?.isFiltered) {
    filter.bankLedger = { $in: await getBankLedgerIdsInScope(compId, scope) };
  }
  const statusFilter = sanitizeScalarFilter(status);
  if (statusFilter && statusFilter !== 'all') {
    filter.status = statusFilter;
  }
  if (fromDate || toDate) {
    filter.date = {};
    if (fromDate) {
      const fDate = new Date(fromDate);
      fDate.setHours(0, 0, 0, 0);
      filter.date.$gte = fDate;
    }
    if (toDate) {
      const tDate = new Date(toDate);
      tDate.setHours(23, 59, 59, 999);
      filter.date.$lte = tDate;
    }
  }
  const safeSearch = escapeRegex(search);
  if (safeSearch) {
    const sRegex = new RegExp(safeSearch, 'i');
    const searchConditions = [
      { narration: sRegex },
      { referenceNumber: sRegex },
    ];
    const num = Number(search.trim().replace(/,/g, ''));
    if (!isNaN(num) && num > 0) {
      searchConditions.push({ amount: num });
    }
    filter.$or = searchConditions;
  }

  const skip = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));

  const [entries, total, summaryAgg] = await Promise.all([
    BankStatementEntry.find(filter)
      .populate('statement', 'fileName importedAt')
      .populate('bankLedger', 'name code')
      .populate({
        path: 'matchedVoucher',
        select: 'voucherNumber date voucherType referenceNumber referenceDate narration entries branch',
        populate: { path: 'voucherType', select: 'name category' },
      })
      .populate('matchedBy', 'name email username')
      .sort({ date: -1, rowNumber: 1 })
      .skip(skip)
      .limit(Math.max(1, Number(limit)))
      .lean(),
    BankStatementEntry.countDocuments(filter),
    BankStatementEntry.aggregate([
      {
        $match: {
          company: compId,
          ...(filter.statement ? { statement: filter.statement } : {}),
          ...(filter.bankLedger ? { bankLedger: filter.bankLedger } : {}),
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' },
        },
      },
    ]),
  ]);

  const summary = {
    totalCount: 0,
    matchedCount: 0,
    unmatchedCount: 0,
    partiallyMatchedCount: 0,
  };
  summaryAgg.forEach((s) => {
    summary.totalCount += s.count;
    if (s._id === 'matched') summary.matchedCount = s.count;
    else if (s._id === 'unmatched') summary.unmatchedCount = s.count;
    else if (s._id === 'partially_matched') summary.partiallyMatchedCount = s.count;
  });

  // Enrich each statement entry with matched voucher summary details
  const formattedEntries = entries.map((entry) => {
    let matchedVoucherInfo = null;
    if (entry.matchedVoucher && !isInScope(scope, entry.matchedVoucher.branch)) {
      return { ...entry, matchedVoucher: null, matchedVoucherInfo: null };
    }
    if (entry.matchedVoucher) {
      const v = entry.matchedVoucher;
      let matchedEntry = null;
      if (entry.matchedEntryId && Array.isArray(v.entries)) {
        matchedEntry = v.entries.find((e) => e._id.toString() === entry.matchedEntryId.toString());
      }
      matchedVoucherInfo = {
        voucherId: v._id,
        voucherNumber: v.voucherNumber,
        voucherDate: v.date,
        voucherType: v.voucherType?.name || '',
        referenceNumber: v.referenceNumber || '',
        referenceDate: v.referenceDate || null,
        amount: matchedEntry ? matchedEntry.amount : (entry.amount || 0),
        entryType: matchedEntry ? matchedEntry.type : (entry.type === 'Cr' ? 'Dr' : 'Cr'),
        narration: matchedEntry?.narration || v.narration || '',
      };
    }

    return {
      ...entry,
      matchedVoucherInfo,
    };
  });

  return {
    entries: formattedEntries,
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / Math.max(1, Number(limit))),
    summary,
  };
}

/**
 * 3. Bank Statement Import: Candidate vouchers for manual matching
 */
export async function getCandidateVouchersForMatching(companyId, statementEntryId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const seId = requireId(statementEntryId, 'statement row');

  const stmtEntry = await BankStatementEntry.findOne({ _id: seId, company: compId })
    .populate('statement', 'fileName')
    .lean();

  if (!stmtEntry) {
    const err = new Error('Statement entry not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const bankLedgerId = stmtEntry.bankLedger;
  // Polarity:
  // Statement Cr (Deposit into bank) <=> Book Dr (Receipt or Contra Inflow)
  // Statement Dr (Withdrawal from bank) <=> Book Cr (Payment or Contra Outflow)
  const expectedBookType = stmtEntry.type === 'Cr' ? 'Dr' : 'Cr';

  // Find all vouchers already matched to other statement entries to prevent double matching
  const alreadyMatched = await BankStatementEntry.find({
    company: compId,
    _id: { $ne: seId },
    status: { $in: ['matched', 'partially_matched'] },
    matchedVoucher: { $ne: null },
    matchedEntryId: { $ne: null },
  })
    .select('matchedVoucher matchedEntryId')
    .lean();

  const matchedKeySet = new Set(
    alreadyMatched.map((m) => `${m.matchedVoucher.toString()}_${m.matchedEntryId.toString()}`)
  );

  // Fetch candidate posted vouchers for this bank ledger (branch-scoped)
  const branchResolved = await resolveReportBranchFilter(companyId, query);
  const candidateVoucherQuery = {
    company: compId,
    status: 'posted',
    'entries.ledger': bankLedgerId,
  };
  if (branchResolved.isFiltered) {
    candidateVoucherQuery.branch = { $in: branchResolved.branchIds };
  }
  const vouchers = await Voucher.find(candidateVoucherQuery)
    .populate('voucherType', 'name category')
    .sort({ date: -1 })
    .lean();

  const candidates = [];
  const stmtDate = new Date(stmtEntry.date);
  const stmtAmount = Number(stmtEntry.amount) || 0;
  const stmtRef = (stmtEntry.referenceNumber || '').trim().toLowerCase();

  for (const v of vouchers) {
    for (const e of v.entries) {
      if ((e.ledger?._id || e.ledger).toString() !== bankLedgerId.toString()) continue;
      if (e.type !== expectedBookType) continue;

      const key = `${v._id.toString()}_${e._id.toString()}`;
      if (matchedKeySet.has(key)) continue; // Exclude already matched!

      const vchDate = new Date(v.date);
      const vchAmount = Number(e.amount) || 0;
      const vchRef = (v.referenceNumber || '').trim().toLowerCase();
      const isCurrentMatch =
        stmtEntry.matchedVoucher &&
        stmtEntry.matchedVoucher.toString() === v._id.toString() &&
        stmtEntry.matchedEntryId &&
        stmtEntry.matchedEntryId.toString() === e._id.toString();

      const daysDiff = Math.abs(stmtDate.getTime() - vchDate.getTime()) / (1000 * 3600 * 24);
      const amountDiff = Math.abs(stmtAmount - vchAmount);
      const isExactAmount = amountDiff < 0.01;
      const isExactRef = Boolean(stmtRef && vchRef && stmtRef === vchRef);

      // Score for ranking
      let score = 0;
      if (isCurrentMatch) score += 200;
      if (isExactRef && isExactAmount) score += 100;
      else if (isExactAmount) score += 70 - Math.min(daysDiff, 30);
      else if (isExactRef) score += 50;
      else if (amountDiff < stmtAmount * 0.1) score += 30;
      else score += Math.max(0, 10 - Math.min(daysDiff, 10));

      const { particulars } = formatLedgerParticulars(v, bankLedgerId);

      candidates.push({
        voucherId: v._id,
        voucherEntryId: e._id,
        voucherNumber: v.voucherNumber,
        voucherDate: v.date,
        voucherType: v.voucherType?.name || '',
        particulars,
        referenceNumber: v.referenceNumber || '',
        referenceDate: v.referenceDate || null,
        amount: vchAmount,
        entryType: e.type,
        narration: e.narration || v.narration || '',
        isExactAmount,
        isExactRef,
        isCurrentMatch: Boolean(isCurrentMatch),
        amountDiff: Math.round(amountDiff * 100) / 100,
        daysDiff: Math.round(daysDiff),
        score,
      });
    }
  }

  // Sort candidates by score desc, then date desc
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return new Date(b.voucherDate) - new Date(a.voucherDate);
  });

  return {
    statementEntry: stmtEntry,
    candidates: candidates.slice(0, 50),
  };
}

/**
 * 3. Bank Statement Import: Manual Match statement entry to posted voucher
 */
export async function manualMatchStatementEntry(companyId, data, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => manualMatchStatementEntryLocked(companyId, data, userId, scope));
}

async function manualMatchStatementEntryLocked(companyId, data, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    statementEntryId,
    voucherId,
    voucherEntryId,
    matchRemarks = '',
    matchType = 'manual',
    markReconciled = false,
  } = data;

  if (!statementEntryId || !voucherId || !voucherEntryId) {
    const err = new Error('Statement Entry ID, Voucher ID, and Voucher Entry ID are required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const seId = requireId(statementEntryId, 'statement row');
  const vId = requireId(voucherId, 'voucher');
  const veId = requireId(voucherEntryId, 'voucher row');

  const stmtEntry = await BankStatementEntry.findOne({ _id: seId, company: compId });
  if (!stmtEntry) {
    const err = new Error('Bank statement entry not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const voucher = await Voucher.findOne({ _id: vId, company: compId, status: 'posted' })
    .populate('voucherType', 'name category');

  if (!voucher) {
    const err = new Error('Posted voucher not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }
  assertVoucherInScope(voucher, scope);

  const targetEntry = voucher.entries.find((e) => e._id.toString() === veId.toString());
  if (!targetEntry) {
    const err = new Error('Voucher entry row not found in voucher.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const entryLedgerId = targetEntry.ledger?._id || targetEntry.ledger;
  if (entryLedgerId.toString() !== stmtEntry.bankLedger.toString()) {
    const err = new Error('Voucher entry bank ledger does not match the statement bank ledger.');
    err.code = 'LEDGER_MISMATCH';
    err.statusCode = 400;
    throw err;
  }

  // Direction check
  const expectedBookType = stmtEntry.type === 'Cr' ? 'Dr' : 'Cr';
  if (targetEntry.type !== expectedBookType) {
    const err = new Error(
      `Transaction direction mismatch: Statement ${stmtEntry.type === 'Cr' ? 'Deposit (Credit)' : 'Withdrawal (Debit)'} ` +
      `must match Book ${expectedBookType === 'Dr' ? 'Receipt/Inflow (Debit)' : 'Payment/Outflow (Credit)'}.`
    );
    err.code = 'DIRECTION_MISMATCH';
    err.statusCode = 400;
    throw err;
  }

  // Prevent one voucher from being matched multiple times
  const existingMatch = await BankStatementEntry.findOne({
    company: compId,
    _id: { $ne: seId },
    matchedVoucher: vId,
    matchedEntryId: veId,
    status: { $in: ['matched', 'partially_matched'] },
  });

  if (existingMatch) {
    const err = new Error('This voucher entry is already matched to another statement transaction.');
    err.code = 'VOUCHER_ALREADY_MATCHED';
    err.statusCode = 400;
    throw err;
  }

  if (Math.abs(Number(targetEntry.amount) - Number(stmtEntry.amount)) >= 0.01) {
    throw bankingError(
      `Amounts do not match: the bank statement shows ₹${Number(stmtEntry.amount).toFixed(2)} and voucher ${voucher.voucherNumber} has ₹${Number(targetEntry.amount).toFixed(2)}. Correct the voucher or record the difference first.`,
      'AMOUNT_MISMATCH'
    );
  }
  const resolvedStatus = 'matched';
  const resolvedMatchType = matchType || 'manual';

  // Rematch: the voucher matched earlier goes back to unreconciled
  const previousRecon = await BankReconciliation.findOne({
    company: compId,
    matchedStatementEntry: seId,
    voucherEntryId: { $ne: veId },
  });
  if (previousRecon) {
    await clearReconciliation(
      previousRecon,
      'statement_unmatched',
      userId,
      `Statement row matched with voucher ${voucher.voucherNumber} instead`
    );
  }

  // Find or create BankReconciliation
  let recon = await BankReconciliation.findOne({
    company: compId,
    bankLedger: stmtEntry.bankLedger,
    voucher: vId,
    voucherEntryId: veId,
  });

  const counterPart = formatLedgerParticulars(voucher, stmtEntry.bankLedger);
  const auditEntry = {
    action: 'statement_matched',
    performedBy: userId,
    performedAt: new Date(),
    previousBankDate: recon?.bankDate || null,
    newBankDate: markReconciled ? stmtEntry.date : (recon?.bankDate || null),
    remarks: matchRemarks || `Manually matched with statement row ref: ${stmtEntry.referenceNumber || 'N/A'}`,
  };

  if (!recon) {
    recon = new BankReconciliation({
      company: compId,
      bankLedger: stmtEntry.bankLedger,
      voucher: vId,
      voucherEntryId: veId,
      voucherNumber: voucher.voucherNumber,
      voucherDate: voucher.date,
      voucherType: voucher.voucherType?._id || null,
      instrumentNumber: voucher.referenceNumber || '',
      instrumentDate: voucher.referenceDate || null,
      amount: Number(targetEntry.amount) || 0,
      entryType: targetEntry.type,
      particulars: counterPart.particulars,
      narration: targetEntry.narration || voucher.narration || '',
      status: markReconciled ? 'reconciled' : 'unreconciled',
      bankDate: markReconciled ? stmtEntry.date : null,
      reconciledAt: markReconciled ? new Date() : null,
      reconciledBy: markReconciled ? userId : null,
      matchedStatementEntry: stmtEntry._id,
      matchType: resolvedMatchType,
      remarks: matchRemarks || 'Manually matched',
      auditTrail: [auditEntry],
    });
  } else {
    recon.matchedStatementEntry = stmtEntry._id;
    recon.matchType = resolvedMatchType;
    if (markReconciled) {
      recon.status = 'reconciled';
      recon.bankDate = stmtEntry.date;
      recon.reconciledAt = new Date();
      recon.reconciledBy = userId;
    }
    if (matchRemarks) recon.remarks = matchRemarks;
    recon.auditTrail.push(auditEntry);
  }

  await recon.save();

  // Update statement entry
  stmtEntry.status = resolvedStatus;
  stmtEntry.matchedVoucher = vId;
  stmtEntry.matchedEntryId = veId;
  stmtEntry.matchedBankReconciliation = recon._id;
  stmtEntry.matchedAt = new Date();
  stmtEntry.matchedBy = userId;
  stmtEntry.matchType = resolvedMatchType;
  stmtEntry.matchRemarks = matchRemarks || '';
  await stmtEntry.save();

  // Update statement header counts
  if (stmtEntry.statement) {
    const sId = stmtEntry.statement;
    const recCount = await BankStatementEntry.countDocuments({
      statement: sId,
      status: { $in: ['matched', 'partially_matched'] },
    });
    const unrecCount = await BankStatementEntry.countDocuments({
      statement: sId,
      status: 'unmatched',
    });
    await BankStatement.findByIdAndUpdate(sId, {
      reconciledRows: recCount,
      unreconciledRows: unrecCount,
    });
  }

  return {
    success: true,
    message: `Statement transaction ${resolvedStatus === 'matched' ? 'matched' : 'partially matched'} successfully.`,
    statementEntry: stmtEntry,
    reconciliation: recon,
  };
}

/**
 * 3. Bank Statement Import: Unmatch statement entry
 */
export async function unmatchStatementEntry(companyId, statementEntryId, data = {}, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () =>
    unmatchStatementEntryLocked(companyId, statementEntryId, data, userId, scope)
  );
}

async function unmatchStatementEntryLocked(companyId, statementEntryId, data, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const seId = requireId(statementEntryId, 'statement row');
  const { reason = 'Unmatched by user' } = data || {};

  const stmtEntry = await BankStatementEntry.findOne({ _id: seId, company: compId });
  if (!stmtEntry) {
    const err = new Error('Statement entry not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (stmtEntry.status === 'unmatched') {
    throw bankingError('This statement row is not matched.', 'NOT_MATCHED', 409);
  }

  const prevVoucher = stmtEntry.matchedVoucher;
  const prevEntryId = stmtEntry.matchedEntryId;
  const matchedVoucher = await Voucher.findOne({ _id: prevVoucher, company: compId }).select('branch').lean();
  if (matchedVoucher) assertVoucherInScope(matchedVoucher, scope);

  // If linked to BankReconciliation
  if (stmtEntry.matchedBankReconciliation || (prevVoucher && prevEntryId)) {
    const recon = await BankReconciliation.findOne({
      company: compId,
      $or: [
        { _id: stmtEntry.matchedBankReconciliation },
        { voucher: prevVoucher, voucherEntryId: prevEntryId },
        { matchedStatementEntry: seId },
      ],
    });

    if (recon) await clearReconciliation(recon, 'statement_unmatched', userId, reason);
  }

  stmtEntry.status = 'unmatched';
  stmtEntry.matchedVoucher = null;
  stmtEntry.matchedEntryId = null;
  stmtEntry.matchedBankReconciliation = null;
  stmtEntry.matchedAt = null;
  stmtEntry.matchedBy = null;
  stmtEntry.matchType = '';
  stmtEntry.matchRemarks = '';
  await stmtEntry.save();

  // Update statement header
  if (stmtEntry.statement) {
    const sId = stmtEntry.statement;
    const recCount = await BankStatementEntry.countDocuments({
      statement: sId,
      status: { $in: ['matched', 'partially_matched'] },
    });
    const unrecCount = await BankStatementEntry.countDocuments({
      statement: sId,
      status: 'unmatched',
    });
    await BankStatement.findByIdAndUpdate(sId, {
      reconciledRows: recCount,
      unreconciledRows: unrecCount,
    });
  }

  return {
    success: true,
    message: 'Statement entry unmatched successfully.',
    statementEntry: stmtEntry,
  };
}

/**
 * 3. Bank Statement Import: Delete Statement Batch
 */
export async function deleteBankStatement(companyId, statementId, userId = null, scope = null) {
  return withCompanyBooksLock(companyId, () => deleteBankStatementLocked(companyId, statementId, userId, scope));
}

async function deleteBankStatementLocked(companyId, statementId, userId, scope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const sId = requireId(statementId, 'statement');

  const statement = await BankStatement.findOne({ _id: sId, company: compId });
  if (!statement) {
    const err = new Error('Bank statement batch not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }
  const statementLedger = await Ledger.findById(statement.bankLedger).select('branch').lean();
  if (statementLedger?.branch && !isInScope(scope, statementLedger.branch)) {
    throw bankingError('Access denied. This bank account belongs to another branch.', 'FORBIDDEN', 403);
  }

  // Get all entries for this statement
  const entries = await BankStatementEntry.find({ statement: sId, company: compId }).select('_id').lean();
  const entryIds = entries.map((e) => e._id);

  // Check if any entries are linked to RECONCILED BankReconciliation records
  const reconciledRecons = await BankReconciliation.find({
    company: compId,
    matchedStatementEntry: { $in: entryIds },
    status: 'reconciled',
  });

  if (reconciledRecons.length > 0) {
    const err = new Error(
      `Cannot delete statement batch: ${reconciledRecons.length} transactions have already been reconciled in Bank Reconciliation. Please unmatch or unreconcile them first.`
    );
    err.code = 'STATEMENT_HAS_RECONCILED_ENTRIES';
    err.statusCode = 400;
    throw err;
  }

  // Unlink any unreconciled BankReconciliations
  await BankReconciliation.updateMany(
    { company: compId, matchedStatementEntry: { $in: entryIds } },
    {
      $set: { matchedStatementEntry: null, matchType: '' },
      $push: {
        auditTrail: {
          action: 'statement_unmatched',
          performedBy: userId,
          performedAt: new Date(),
          remarks: `Statement batch ${statement.fileName} deleted`,
        },
      },
    }
  );

  // Delete all statement entries
  await BankStatementEntry.deleteMany({ statement: sId, company: compId });

  // Delete the statement document
  await BankStatement.deleteOne({ _id: sId, company: compId });

  return {
    success: true,
    message: `Statement batch ${statement.fileName} deleted successfully.`,
  };
}

/**
 * 4. BRS Reports: Official Bank Reconciliation Statement
 */
export async function getBrsReport(companyId, query = {}) {
  const { bankLedgerId, asOfDate: rawAsOfDate, branchId, branch, _authBranchScope } = query;
  const asOfDate = rawAsOfDate ? new Date(rawAsOfDate) : new Date();
  if (isNaN(asOfDate.getTime())) throw bankingError('Please enter a valid As of date.');

  // A bank statement covers the whole account, so only branch-restricted users get a part of it
  const isRestricted = _authBranchScope && !_authBranchScope.canAccessAllBranches;
  const reconData = await getBankReconciliation(companyId, {
    bankLedgerId,
    toDate: asOfDate,
    status: 'all',
    ...(isRestricted ? { branchId, branch, _authBranchScope } : {}),
  });

  const pendingPayments = reconData.transactions.filter(
    (t) => t.status === 'unreconciled' && t.type === 'Cr'
  );

  const pendingReceipts = reconData.transactions.filter(
    (t) => t.status === 'unreconciled' && t.type === 'Dr'
  );

  return {
    asOfDate,
    bankLedger: reconData.bankLedger,
    summary: reconData.summary,
    pendingPayments, // Cheques issued but not presented
    pendingReceipts, // Deposits not yet credited
  };
}

/**
 * 4. BRS Reports: Bank Book and Cash Book Registers
 */
export async function getCashOrBankBook(companyId, type = 'bank', query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { ledgerId, fromDate: rawFromDate, toDate: rawToDate, search, branch, branchId } = query;

  const toDate = rawToDate ? new Date(rawToDate) : new Date();
  toDate.setHours(23, 59, 59, 999);

  let fromDate;
  if (rawFromDate) {
    fromDate = new Date(rawFromDate);
    fromDate.setHours(0, 0, 0, 0);
  } else {
    fromDate = new Date(toDate.getFullYear(), 3, 1);
    if (toDate < fromDate) fromDate = new Date(toDate.getFullYear() - 1, 3, 1);
  }

  // Branch filtering (authorized via resolveReportBranchFilter)
  const branchResolved = await resolveReportBranchFilter(companyId, query);
  const branchFilter = {};
  if (branchResolved.isFiltered) {
    branchFilter.branch = { $in: branchResolved.branchIds };
  }

  // Find candidate ledgers
  let candidateLedgers = [];
  if (ledgerId && ledgerId !== 'all') {
    if (!mongoose.Types.ObjectId.isValid(ledgerId)) {
      const err = new Error('Invalid cash or bank ledger ID format.');
      err.code = 'INVALID_LEDGER_ID';
      err.statusCode = 400;
      throw err;
    }
    const l = await Ledger.findOne({ _id: new mongoose.Types.ObjectId(ledgerId), company: compId })
      .populate('group', 'name nature')
      .lean();
    if (!l) {
      const err = new Error('Cash or bank ledger not found for this company.');
      err.code = 'LEDGER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    candidateLedgers = [l];
  } else {
    const accountsData = await getBankAccounts(compId, { includeInactive: false });
    candidateLedgers = type === 'bank' ? accountsData.bankAccounts : accountsData.cashAccounts;
  }

  const ledgerIds = candidateLedgers.map((l) => new mongoose.Types.ObjectId(l._id));

  // Compute opening balance before fromDate
  let totalOpeningBal = 0;
  for (const l of candidateLedgers) {
    totalOpeningBal += getLedgerOpeningForScope(l, branchResolved).signed;
  }

  const priorVouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    date: { $lt: fromDate },
    'entries.ledger': { $in: ledgerIds },
    ...branchFilter,
  })
    .select('entries')
    .lean();

  let priorDr = 0;
  let priorCr = 0;
  for (const v of priorVouchers) {
    for (const e of v.entries) {
      if (ledgerIds.some((id) => id.toString() === (e.ledger?._id || e.ledger).toString())) {
        if (e.type === 'Dr') priorDr += Number(e.amount) || 0;
        else priorCr += Number(e.amount) || 0;
      }
    }
  }

  let runningBalance = Math.round((totalOpeningBal + priorDr - priorCr) * 100) / 100;
  const openingBalance = runningBalance;

  // Fetch in-period vouchers
  const vouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    date: { $gte: fromDate, $lte: toDate },
    'entries.ledger': { $in: ledgerIds },
    ...branchFilter,
  })
    .populate('voucherType', 'name category')
    .populate('entries.ledger', 'name code')
    .populate('branch', 'name code')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  const entries = [];
  let totalDebit = 0;
  let totalCredit = 0;

  for (const v of vouchers) {
    for (const e of v.entries) {
      const eLedgerId = (e.ledger?._id || e.ledger).toString();
      if (!ledgerIds.some((id) => id.toString() === eLedgerId)) continue;

      const amt = Number(e.amount) || 0;
      if (e.type === 'Dr') {
        runningBalance = Math.round((runningBalance + amt) * 100) / 100;
        totalDebit += amt;
      } else {
        runningBalance = Math.round((runningBalance - amt) * 100) / 100;
        totalCredit += amt;
      }

      const counterPart = formatLedgerParticulars(v, eLedgerId);

      entries.push({
        id: `${v._id}_${e._id}`,
        voucherId: v._id,
        voucherDate: v.date,
        voucherNumber: v.voucherNumber,
        voucherType: v.voucherType?.name || 'Voucher',
        branch: v.branch ? { _id: v.branch._id, name: v.branch.name, code: v.branch.code } : null,
        accountName: e.ledger?.name || 'Account',
        particulars: counterPart.particulars,
        instrumentNumber: v.referenceNumber || '',
        instrumentDate: v.referenceDate || null,
        debit: e.type === 'Dr' ? amt : 0,
        credit: e.type === 'Cr' ? amt : 0,
        runningBalance,
        narration: e.narration || v.narration || '',
      });
    }
  }

  let filteredEntries = entries;
  if (search && search.trim()) {
    const s = search.trim().toLowerCase();
    filteredEntries = filteredEntries.filter(
      (e) =>
        e.voucherNumber.toLowerCase().includes(s) ||
        e.particulars.toLowerCase().includes(s) ||
        e.instrumentNumber.toLowerCase().includes(s) ||
        e.narration.toLowerCase().includes(s)
    );
  }

  return {
    bookType: type === 'bank' ? 'Bank Book' : 'Cash Book',
    period: { fromDate, toDate },
    ledgerCount: candidateLedgers.length,
    selectedLedgers: candidateLedgers.map((l) => ({ _id: l._id, name: l.name })),
    openingBalance,
    totalDebit: Math.round(totalDebit * 100) / 100,
    totalCredit: Math.round(totalCredit * 100) / 100,
    closingBalance: runningBalance,
    entries: filteredEntries,
  };
}

/**
 * 5. Audit Trail: Fetch reconciliation audit logs
 */
export async function getBankingAuditTrail(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, page = 1, limit = 50, _branchScope: scope = null } = query;

  const filter = { company: compId };
  if (bankLedgerId && bankLedgerId !== 'all') {
    filter.bankLedger = requireId(bankLedgerId, 'bank account');
  }
  if (scope?.isFiltered) {
    filter.voucher = {
      $in: await Voucher.find({ company: compId, branch: { $in: scope.branchIds } }).distinct('_id'),
    };
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const recons = await BankReconciliation.find(filter)
    .populate('bankLedger', 'name code')
    .populate('voucher', 'voucherNumber date')
    .populate('auditTrail.performedBy', 'name email username')
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limitNum)
    .lean();

  const auditEvents = [];
  for (const r of recons) {
    for (const a of r.auditTrail || []) {
      auditEvents.push({
        _id: a._id,
        action: a.action,
        bankLedger: r.bankLedger,
        voucherNumber: r.voucherNumber,
        voucherDate: r.voucherDate,
        amount: r.amount,
        entryType: r.entryType,
        particulars: r.particulars,
        previousBankDate: a.previousBankDate,
        newBankDate: a.newBankDate,
        performedBy: a.performedBy,
        performedAt: a.performedAt,
        remarks: a.remarks,
      });
    }
  }

  // Sort descending by timestamp
  auditEvents.sort((a, b) => new Date(b.performedAt).getTime() - new Date(a.performedAt).getTime());

  const totalCount = await BankReconciliation.countDocuments(filter);

  return {
    events: auditEvents,
    pagination: {
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(totalCount / limitNum),
    },
  };
}


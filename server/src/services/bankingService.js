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

/**
 * Determine if a ledger is a Bank Account (vs Cash or General)
 */
export async function isBankLedger(companyId, ledgerDoc) {
  if (!ledgerDoc) return false;
  if (ledgerDoc.accountType === 'Bank') return true;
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
export async function calculateDynamicLedgerBalance(companyId, ledgerId, asOfDate = new Date()) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const lId = new mongoose.Types.ObjectId(ledgerId);
  const toDate = new Date(asOfDate);
  toDate.setHours(23, 59, 59, 999);

  const ledger = await Ledger.findOne({ _id: lId, company: compId }).lean();
  if (!ledger) return { bookBalance: 0, openingBalance: 0, totalDebit: 0, totalCredit: 0 };

  const opBal = Number(ledger.openingBalance) || 0;
  const opType = ledger.openingBalanceType || 'Dr';
  const initialBalance = opType === 'Dr' ? opBal : -opBal;

  const vouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    date: { $lte: toDate },
    'entries.ledger': lId,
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
  const { includeInactive = false, search } = query;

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

    const balanceInfo = await calculateDynamicLedgerBalance(compId, l._id);

    // Count unreconciled transactions for bank ledgers
    let unreconciledCount = 0;
    let latestStatement = null;

    if (isBank) {
      // Find vouchers for this bank ledger
      const bankVouchers = await Voucher.find({
        company: compId,
        status: 'posted',
        'entries.ledger': l._id,
      })
        .select('_id entries')
        .lean();

      let totalBankEntriesCount = 0;
      for (const bv of bankVouchers) {
        for (const e of bv.entries) {
          if ((e.ledger?._id || e.ledger).toString() === l._id.toString()) {
            totalBankEntriesCount++;
          }
        }
      }

      const reconciledCount = await BankReconciliation.countDocuments({
        company: compId,
        bankLedger: l._id,
        status: 'reconciled',
      });

      unreconciledCount = Math.max(0, totalBankEntriesCount - reconciledCount);

      latestStatement = await BankStatement.findOne({
        company: compId,
        bankLedger: l._id,
      })
        .sort({ createdAt: -1 })
        .select('fileName closingBalance importedAt totalRows reconciledRows')
        .lean();
    }

    const accountObj = {
      _id: l._id,
      name: l.name,
      code: l.code || '',
      accountType: l.accountType,
      group: l.group,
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

  const ledger = new Ledger({
    company: compId,
    name: name.trim(),
    code: code ? code.trim() : '',
    accountType: 'Bank',
    group: targetGroup._id,
    openingBalance: Math.max(0, Number(openingBalance) || 0),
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
export async function updateBankAccount(companyId, ledgerId, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const lId = new mongoose.Types.ObjectId(ledgerId);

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

  if (name && name.trim()) ledger.name = name.trim();
  if (code !== undefined) ledger.code = code ? code.trim() : '';
  if (openingBalance !== undefined) ledger.openingBalance = Math.max(0, Number(openingBalance) || 0);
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

  const bId = new mongoose.Types.ObjectId(bankLedgerId);

  const bankLedger = await Ledger.findOne({ _id: bId, company: compId })
    .populate('group', 'name nature')
    .lean();

  if (!bankLedger) {
    const err = new Error('Bank ledger not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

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

  // 1. Calculate opening book balance at fromDate
  const opBal = Number(bankLedger.openingBalance) || 0;
  const initialBal = bankLedger.openingBalanceType === 'Dr' ? opBal : -opBal;
  const branchResolved = await resolveReportBranchFilter(companyId, query);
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
  for (const v of priorVouchers) {
    for (const e of v.entries) {
      if ((e.ledger?._id || e.ledger).toString() === bId.toString()) {
        if (e.type === 'Dr') priorDebit += Number(e.amount) || 0;
        else priorCredit += Number(e.amount) || 0;
      }
    }
  }

  const periodOpeningBalance = Math.round((initialBal + priorDebit - priorCredit) * 100) / 100;

  // 2. Fetch all posted vouchers for this bank ledger up to toDate
  const vouchers = await Voucher.find({
    company: compId,
    status: 'posted',
    date: { $gte: fromDate, $lte: toDate },
    'entries.ledger': bId,
    ...brsBranchFilter,
  })
    .populate('voucherType', 'name category')
    .populate('entries.ledger', 'name code accountType')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  // 3. Fetch all reconciliation records for this bank ledger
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

    for (const e of v.entries) {
      const eLedgerId = (e.ledger?._id || e.ledger).toString();
      if (eLedgerId !== bId.toString()) continue;

      const amt = Number(e.amount) || 0;
      const key = `${v._id.toString()}_${e._id.toString()}`;
      const recon = reconMap.get(key);

      const isReconciled = recon && recon.status === 'reconciled' && recon.bankDate;

      if (e.type === 'Dr') {
        periodDebit += amt;
        if (!isReconciled) {
          depositsNotCredited += amt;
          depositsCount++;
        }
      } else {
        periodCredit += amt;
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

  // Fetch latest statement closing balance if available
  const latestStatement = await BankStatement.findOne({
    company: compId,
    bankLedger: bId,
  })
    .sort({ createdAt: -1 })
    .select('fileName closingBalance statementToDate totalRows reconciledRows')
    .lean();

  const actualStatementBalance = latestStatement?.closingBalance !== null && latestStatement?.closingBalance !== undefined
    ? latestStatement.closingBalance
    : null;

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
export async function reconcileTransactions(companyId, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { items = [] } = data;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('No items provided for reconciliation.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const results = [];

  for (const item of items) {
    const { voucherId, voucherEntryId, bankDate, remarks } = item;
    if (!voucherId || !voucherEntryId || !bankDate) {
      continue;
    }

    const vId = new mongoose.Types.ObjectId(voucherId);
    const veId = new mongoose.Types.ObjectId(voucherEntryId);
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

    if (!voucher) continue;

    const entry = voucher.entries.find((e) => e._id.toString() === veId.toString());
    if (!entry) continue;

    const bankLedgerId = entry.ledger?._id || entry.ledger;

    // Check existing reconciliation
    let recon = await BankReconciliation.findOne({
      company: compId,
      bankLedger: bankLedgerId,
      voucher: vId,
      voucherEntryId: veId,
    });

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
export async function unmatchTransaction(companyId, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { voucherId, voucherEntryId, reason = 'Reconciliation reversed' } = data;

  if (!voucherId || !voucherEntryId) {
    const err = new Error('Voucher ID and Voucher Entry ID are required to unmatch.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const vId = new mongoose.Types.ObjectId(voucherId);
  const veId = new mongoose.Types.ObjectId(voucherEntryId);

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

  const prevBankDate = recon.bankDate;

  // If this reconciliation was linked to a statement entry, unmatch that statement entry too
  if (recon.matchedStatementEntry) {
    await BankStatementEntry.findOneAndUpdate(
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

/**
 * Robust date parser supporting DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, ISO, etc.
 */
export function parseBankDate(rawDateStr) {
  if (!rawDateStr) return null;
  const str = String(rawDateStr).trim();

  // Check DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const ddmmyyyy = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (ddmmyyyy) {
    const day = parseInt(ddmmyyyy[1], 10);
    const month = parseInt(ddmmyyyy[2], 10) - 1;
    const year = parseInt(ddmmyyyy[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }

  // Check YYYY-MM-DD or YYYY/MM/DD
  const yyyymmdd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (yyyymmdd) {
    const year = parseInt(yyyymmdd[1], 10);
    const month = parseInt(yyyymmdd[2], 10) - 1;
    const day = parseInt(yyyymmdd[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }

  // Fallback to standard JS Date
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * 3. Bank Statement Import: Parse and preview CSV rows before importing
 */
export function parseCsvRows(csvString) {
  const lines = csvString
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV content must contain at least a header row and one data row.');
  }

  // Parse CSV line taking quotes into account
  const parseLine = (line) => {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        inQuotes = !inQuotes;
      } else if (c === ',' && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += c;
      }
    }
    result.push(cur.trim());
    return result;
  };

  const headers = parseLine(lines[0]);
  const rows = [];

  for (let idx = 1; idx < lines.length; idx++) {
    const vals = parseLine(lines[idx]);
    if (vals.length === 0 || (vals.length === 1 && !vals[0])) continue;
    const rowObj = {};
    headers.forEach((h, hIdx) => {
      rowObj[h] = vals[hIdx] !== undefined ? vals[hIdx] : '';
    });
    rows.push(rowObj);
  }

  return { headers, rows };
}

/**
 * 3. Bank Statement Import: Validate rows and check for duplicates prior to persisting
 */
export async function validateStatementRows(companyId, data) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, rows = [], columnMapping = {} } = data;

  if (!bankLedgerId) {
    const err = new Error('Bank Ledger ID is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const bId = new mongoose.Types.ObjectId(bankLedgerId);
  const dateKey = columnMapping.date || 'Date';
  const narrationKey = columnMapping.narration || columnMapping.description || 'Description';
  const refKey = columnMapping.referenceNumber || columnMapping.chequeNumber || 'Reference';
  const withdrawalKey = columnMapping.withdrawal || columnMapping.debit || 'Debit';
  const depositKey = columnMapping.deposit || columnMapping.credit || 'Credit';
  const balanceKey = columnMapping.balance || 'Balance';
  const amountKey = columnMapping.amount || columnMapping.transactionAmount;
  const typeKey = columnMapping.type || columnMapping.transactionType || columnMapping.drCr;

  const cleanNum = (val) => {
    if (!val) return 0;
    const clean = String(val).replace(/[^0-9.-]/g, '');
    return Number(clean) || 0;
  };

  let validCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  const duplicates = [];
  const warnings = [];
  const sampleParsed = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const rowNum = idx + 1;

    const rawDate = r[dateKey];
    const parsedDate = parseBankDate(rawDate);
    if (!parsedDate) {
      invalidCount++;
      warnings.push({ rowNumber: rowNum, message: `Invalid or missing date: "${rawDate || ''}"` });
      continue;
    }

    let withdrawal = Math.abs(cleanNum(r[withdrawalKey]));
    let deposit = Math.abs(cleanNum(r[depositKey]));
    const balance = r[balanceKey] !== undefined && r[balanceKey] !== '' ? cleanNum(r[balanceKey]) : null;
    const narration = (r[narrationKey] || '').toString().trim();
    const referenceNumber = (r[refKey] || '').toString().trim();

    if (!withdrawal && !deposit && amountKey && r[amountKey] !== undefined) {
      const rawAmt = cleanNum(r[amountKey]);
      const rawType = (r[typeKey] || '').toString().trim().toUpperCase();
      if (rawType.startsWith('CR') || rawType.startsWith('DEP') || rawType === '+') {
        deposit = Math.abs(rawAmt);
      } else if (rawType.startsWith('DR') || rawType.startsWith('WITH') || rawType === '-') {
        withdrawal = Math.abs(rawAmt);
      } else if (rawAmt < 0) {
        withdrawal = Math.abs(rawAmt);
      } else {
        deposit = Math.abs(rawAmt);
      }
    }

    let amount = 0;
    let type = 'Dr';
    if (deposit > 0) {
      amount = deposit;
      type = 'Cr';
    } else if (withdrawal > 0) {
      amount = withdrawal;
      type = 'Dr';
    } else {
      invalidCount++;
      warnings.push({ rowNumber: rowNum, message: 'Row has neither debit nor credit amount.' });
      continue;
    }

    // Check duplicate
    const isDup = await BankStatementEntry.findOne({
      company: compId,
      bankLedger: bId,
      date: parsedDate,
      amount,
      type,
      referenceNumber: referenceNumber || '',
    }).lean();

    if (isDup) {
      duplicateCount++;
      duplicates.push({ rowNumber: rowNum, date: parsedDate, amount, type, referenceNumber, narration });
    } else {
      validCount++;
      if (sampleParsed.length < 15) {
        sampleParsed.push({
          rowNumber: rowNum,
          date: parsedDate,
          narration,
          referenceNumber,
          withdrawal,
          deposit,
          amount,
          type,
          balance,
        });
      }
    }
  }

  return {
    totalRows: rows.length,
    validCount,
    duplicateCount,
    invalidCount,
    duplicates,
    warnings: warnings.slice(0, 20),
    sampleParsed,
  };
}

/**
 * 3. Bank Statement Import: Save imported statement and entries
 */
export async function importBankStatement(companyId, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    bankLedgerId,
    fileName = 'bank_statement.csv',
    rows = [],
    columnMapping = {},
    duplicateCheck = true,
    notes = '',
  } = data;

  if (!bankLedgerId) {
    const err = new Error('Bank Ledger ID is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    const err = new Error('No rows provided for bank statement import.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const bId = new mongoose.Types.ObjectId(bankLedgerId);
  const ledger = await Ledger.findOne({ _id: bId, company: compId });
  if (!ledger) {
    const err = new Error('Bank ledger not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // Column Mapping defaults
  const dateKey = columnMapping.date || 'Date';
  const narrationKey = columnMapping.narration || columnMapping.description || 'Description';
  const refKey = columnMapping.referenceNumber || columnMapping.chequeNumber || 'Reference';
  const withdrawalKey = columnMapping.withdrawal || columnMapping.debit || 'Debit';
  const depositKey = columnMapping.deposit || columnMapping.credit || 'Credit';
  const balanceKey = columnMapping.balance || 'Balance';
  const amountKey = columnMapping.amount || columnMapping.transactionAmount;
  const typeKey = columnMapping.type || columnMapping.transactionType || columnMapping.drCr;

  const validEntries = [];
  const duplicateEntries = [];
  let minDate = null;
  let maxDate = null;
  let lastBalance = null;
  let firstBalance = null;

  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const rowNum = idx + 1;

    // Date
    const rawDate = r[dateKey];
    if (!rawDate) continue;
    const parsedDate = parseBankDate(rawDate);
    if (!parsedDate || isNaN(parsedDate.getTime())) continue;

    if (!minDate || parsedDate < minDate) minDate = parsedDate;
    if (!maxDate || parsedDate > maxDate) maxDate = parsedDate;

    // Narration & Reference
    const narration = (r[narrationKey] || '').toString().trim();
    const referenceNumber = (r[refKey] || '').toString().trim();

    // Amounts
    const cleanNum = (val) => {
      if (!val) return 0;
      const clean = String(val).replace(/[^0-9.-]/g, '');
      return Number(clean) || 0;
    };

    let withdrawal = Math.abs(cleanNum(r[withdrawalKey]));
    let deposit = Math.abs(cleanNum(r[depositKey]));
    const balance = r[balanceKey] !== undefined && r[balanceKey] !== '' ? cleanNum(r[balanceKey]) : null;

    if (!withdrawal && !deposit && amountKey && r[amountKey] !== undefined) {
      const rawAmt = cleanNum(r[amountKey]);
      const rawType = (r[typeKey] || '').toString().trim().toUpperCase();
      if (rawType.startsWith('CR') || rawType.startsWith('DEP') || rawType === '+') {
        deposit = Math.abs(rawAmt);
      } else if (rawType.startsWith('DR') || rawType.startsWith('WITH') || rawType === '-') {
        withdrawal = Math.abs(rawAmt);
      } else if (rawAmt < 0) {
        withdrawal = Math.abs(rawAmt);
      } else {
        deposit = Math.abs(rawAmt);
      }
    }

    if (firstBalance === null && balance !== null) firstBalance = balance;
    if (balance !== null) lastBalance = balance;

    let amount = 0;
    let type = 'Dr'; // Dr = bank withdrawal; Cr = bank deposit

    if (deposit > 0) {
      amount = deposit;
      type = 'Cr';
    } else if (withdrawal > 0) {
      amount = withdrawal;
      type = 'Dr';
    } else {
      continue; // Skip zero amount rows
    }

    // Duplicate Check
    if (duplicateCheck) {
      const isDup = await BankStatementEntry.findOne({
        company: compId,
        bankLedger: bId,
        date: parsedDate,
        amount,
        type,
        referenceNumber: referenceNumber || '',
      }).lean();

      if (isDup) {
        duplicateEntries.push({ rowNum, date: parsedDate, amount, type, referenceNumber });
        continue; // skip duplicate row
      }
    }

    validEntries.push({
      company: compId,
      bankLedger: bId,
      rowNumber: rowNum,
      date: parsedDate,
      narration,
      referenceNumber,
      withdrawal,
      deposit,
      amount,
      type,
      balance,
      status: 'unmatched',
    });
  }

  if (validEntries.length === 0) {
    const err = new Error(
      duplicateEntries.length > 0
        ? `All ${duplicateEntries.length} statement rows were skipped as duplicates.`
        : 'No valid transaction rows found in the imported statement.'
    );
    err.code = 'NO_VALID_ROWS';
    err.statusCode = 400;
    throw err;
  }

  // Create BankStatement header
  const statement = new BankStatement({
    company: compId,
    bankLedger: bId,
    fileName,
    statementFromDate: minDate,
    statementToDate: maxDate,
    openingBalance: firstBalance,
    closingBalance: lastBalance,
    totalRows: rows.length,
    reconciledRows: 0,
    unreconciledRows: validEntries.length,
    importedBy: userId,
    notes,
  });

  await statement.save();

  // Attach statement ID to entries and bulk insert
  const entryDocs = validEntries.map((e) => ({
    ...e,
    statement: statement._id,
  }));

  const insertedEntries = await BankStatementEntry.insertMany(entryDocs);

  return {
    statement,
    importedCount: insertedEntries.length,
    skippedDuplicatesCount: duplicateEntries.length,
    duplicates: duplicateEntries,
  };
}

/**
 * 3. Auto-Matching: Match unreconciled book transactions with unmatched statement entries
 */
export async function autoMatchBankStatement(companyId, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, statementId, maxDaysDiff = 15 } = data;

  if (!bankLedgerId) {
    const err = new Error('Bank Ledger ID is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const bId = new mongoose.Types.ObjectId(bankLedgerId);

  // Unmatched statement entries query
  const stmtFilter = {
    company: compId,
    bankLedger: bId,
    status: 'unmatched',
  };
  if (statementId) {
    stmtFilter.statement = new mongoose.Types.ObjectId(statementId);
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

/**
 * 3. Bank Statement Import: Get statement batches (Batch Import History)
 */
export async function getBankStatements(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { bankLedgerId, search, limit = 50, page = 1 } = query;

  const filter = { company: compId };
  if (bankLedgerId && mongoose.Types.ObjectId.isValid(bankLedgerId)) {
    filter.bankLedger = new mongoose.Types.ObjectId(bankLedgerId);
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
    page = 1,
    limit = 100,
  } = query;

  const filter = { company: compId };

  if (statementId && mongoose.Types.ObjectId.isValid(statementId)) {
    filter.statement = new mongoose.Types.ObjectId(statementId);
  }
  if (bankLedgerId && mongoose.Types.ObjectId.isValid(bankLedgerId)) {
    filter.bankLedger = new mongoose.Types.ObjectId(bankLedgerId);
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
        select: 'voucherNumber date voucherType referenceNumber referenceDate narration entries',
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
          ...(statementId ? { statement: new mongoose.Types.ObjectId(statementId) } : {}),
          ...(bankLedgerId ? { bankLedger: new mongoose.Types.ObjectId(bankLedgerId) } : {}),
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
  const seId = new mongoose.Types.ObjectId(statementEntryId);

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
export async function manualMatchStatementEntry(companyId, data, userId = null) {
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

  const seId = new mongoose.Types.ObjectId(statementEntryId);
  const vId = new mongoose.Types.ObjectId(voucherId);
  const veId = new mongoose.Types.ObjectId(voucherEntryId);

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

  // Determine resolved status and match type
  const amountDiff = Math.abs(Number(targetEntry.amount) - Number(stmtEntry.amount));
  const isExact = amountDiff < 0.01;
  const resolvedStatus = isExact ? 'matched' : 'partially_matched';
  const resolvedMatchType = isExact ? (matchType || 'manual') : 'partial';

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
export async function unmatchStatementEntry(companyId, statementEntryId, data = {}, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const seId = new mongoose.Types.ObjectId(statementEntryId);
  const { reason = 'Unmatched by user' } = data;

  const stmtEntry = await BankStatementEntry.findOne({ _id: seId, company: compId });
  if (!stmtEntry) {
    const err = new Error('Statement entry not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const prevVoucher = stmtEntry.matchedVoucher;
  const prevEntryId = stmtEntry.matchedEntryId;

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

    if (recon) {
      recon.matchedStatementEntry = null;
      recon.matchType = '';
      recon.auditTrail.push({
        action: 'statement_unmatched',
        performedBy: userId,
        performedAt: new Date(),
        previousBankDate: recon.bankDate,
        newBankDate: recon.bankDate,
        remarks: reason,
      });
      await recon.save();
    }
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
export async function deleteBankStatement(companyId, statementId, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const sId = new mongoose.Types.ObjectId(statementId);

  const statement = await BankStatement.findOne({ _id: sId, company: compId });
  if (!statement) {
    const err = new Error('Bank statement batch not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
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
  const { bankLedgerId, asOfDate: rawAsOfDate } = query;
  const asOfDate = rawAsOfDate ? new Date(rawAsOfDate) : new Date();

  const reconData = await getBankReconciliation(companyId, {
    bankLedgerId,
    toDate: asOfDate,
    status: 'all',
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
    const op = Number(l.openingBalance) || 0;
    const initial = l.openingBalanceType === 'Dr' ? op : -op;
    totalOpeningBal += initial;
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
  const { bankLedgerId, page = 1, limit = 50 } = query;

  const filter = { company: compId };
  if (bankLedgerId && bankLedgerId !== 'all') {
    filter.bankLedger = new mongoose.Types.ObjectId(bankLedgerId);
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


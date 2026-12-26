import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import { calculateClosingBalance } from './ledgerService.js';
import { parseDateBounds } from './dayBookService.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from './ledgerService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';
import { getFinancialYearBounds, getFinancialYearLabel } from './invoiceBillingHelper.js';

/**
 * Generate a complete, hierarchical Balance Sheet Report as of a specific cut-off date.
 *
 * Accounting Rules:
 * 1. Balance Sheet is a position statement as of a cut-off date (As-on Date):
 *    Includes master opening balances and all POSTED voucher entries with date <= asOnDate.
 * 2. Strictly Balance Sheet accounts: Groups and Ledgers where nature === 'Assets' or 'Liabilities'.
 *    Nominal accounts (Income and Expenses) are excluded from the main asset/liability ledger listing
 *    and instead integrated via accumulated Net Profit / Net Loss.
 * 3. Excludes draft, cancelled, and unposted vouchers.
 * 4. Profit & Loss Integration:
 *    - Calculates accumulated Net Profit/Loss up to the as-on date from all posted Income and Expense entries.
 *    - Integrates this Net Profit / Loss into the Capital / Equity / Reserves & Surplus section.
 *    - Avoids double-counting if an existing Profit & Loss A/c ledger carries opening retained earnings.
 * 5. Bank Accounts & Overdraft Presentation Adjustment:
 *    - Normal debit balances in Bank Accounts are presented under Assets (Current Assets -> Bank Accounts).
 *    - Credit balances (overdrafts) in Bank Accounts are presented under Liabilities as Bank Overdraft
 *      (under Loans (Liability) / Bank OD A/c) rather than as negative assets.
 *    - Conversely, debit balances in Bank OD accounts are presented under Assets.
 *    - The original ledger and accounting group in master data remain unchanged.
 *    - Each bank balance is counted exactly once and never in both Assets and Liabilities.
 * 6. Accounting Equation:
 *    Assets = Liabilities + Equity
 *    Total Assets = Total External Liabilities + Total Equity (including Net Profit) + Opening Difference.
 *    Difference is never artificially forced to zero.
 * 7. Hierarchical group rollups without double counting parent groups and child ledgers.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - { asOnDate, toDate, date }
 * @returns {Promise<object>}
 */
export async function getBalanceSheet(companyId, query = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  // Ensure predefined accounting groups and system ledgers exist
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);

  const companyObjectId = new mongoose.Types.ObjectId(companyId);

  // 1. Fetch company profile
  const company = await Company.findById(companyId)
    .select('name mailingName financialYearFrom booksBeginningFrom currencySymbol currencyCode')
    .lean();

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // 2. Parse As-on cut-off date / Financial Year
  // Balance sheet uses a single cut-off date. Accept asOnDate, toDate, date, or financialYear.
  const rawCutoff = query.asOnDate || query.toDate || query.date;
  let cutoffDate = null;
  let fyApplied = '';

  if (rawCutoff) {
    const { to } = parseDateBounds(null, rawCutoff);
    cutoffDate = to;
    if (to) {
      fyApplied = getFinancialYearLabel(to, company.financialYearFrom);
    }
  } else if (query.financialYear && String(query.financialYear).trim().toUpperCase() !== 'ALL') {
    const fyMatch = String(query.financialYear).trim().match(/^(\d{4})(?:-(\d{2,4}))?$/);
    if (fyMatch) {
      const startYear = parseInt(fyMatch[1], 10);
      fyApplied = `${startYear}-${String(startYear + 1).slice(-2)}`;
      const { end } = getFinancialYearBounds(new Date(startYear, 6, 1), company.financialYearFrom);
      cutoffDate = end;
    }
  }

  // 3. Load all Accounting Groups for this company with nature Assets or Liabilities
  const [bsGroups, allCompanyGroups] = await Promise.all([
    AccountingGroup.find({
      company: companyId,
      nature: { $in: ['Assets', 'Liabilities'] },
    })
      .populate('parent', 'name nature isSubLedger affectsGrossProfit isSystem code')
      .sort({ isSystem: -1, name: 1 })
      .lean(),
    AccountingGroup.find({ company: companyId }).select('_id name nature affectsGrossProfit').lean(),
  ]);

  const bsGroupIds = bsGroups.map((g) => g._id);

  // 4. Load all Ledgers belonging to Assets and Liabilities groups (with populated parent group)
  const [bsLedgers, pnlLedgers] = await Promise.all([
    Ledger.find({
      company: companyId,
      group: { $in: bsGroupIds },
    })
      .populate({
        path: 'group',
        select: 'name nature classification isSystem code parent',
        populate: { path: 'parent', select: 'name nature code' },
      })
      .sort({ isSystem: -1, name: 1 })
      .lean(),
    Ledger.find({
      company: companyId,
      group: {
        $in: allCompanyGroups
          .filter((g) => g.nature === 'Income' || g.nature === 'Expenses')
          .map((g) => g._id),
      },
    })
      .populate('group', 'name nature affectsGrossProfit')
      .lean(),
  ]);

  const bsLedgerIds = bsLedgers.map((l) => l._id);
  const pnlLedgerIds = pnlLedgers.map((l) => l._id);

  // 5. Aggregate voucher movements up to cutoffDate for BS ledgers
  const voucherMatch = {
    company: companyObjectId,
    status: 'posted',
  };

  const branchFilter = await resolveReportBranchFilter(companyId, query);
  if (branchFilter.isFiltered) {
    voucherMatch.branch = { $in: branchFilter.branchIds };
  }

  if (cutoffDate) {
    voucherMatch.date = { $lte: cutoffDate };
  }

  // Aggregate in single pass for BS ledgers
  const bsVoucherAgg = await Voucher.aggregate([
    { $match: voucherMatch },
    { $unwind: '$entries' },
    {
      $match: {
        'entries.ledger': { $in: bsLedgerIds },
      },
    },
    {
      $group: {
        _id: '$entries.ledger',
        totalDebit: {
          $sum: {
            $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0],
          },
        },
        totalCredit: {
          $sum: {
            $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0],
          },
        },
      },
    },
  ]);

  const bsMovementsMap = new Map();
  for (const row of bsVoucherAgg) {
    if (row._id) {
      bsMovementsMap.set(row._id.toString(), {
        totalDebit: Math.round((row.totalDebit || 0) * 100) / 100,
        totalCredit: Math.round((row.totalCredit || 0) * 100) / 100,
      });
    }
  }

  // 6. Aggregate movements up to cutoffDate for P&L ledgers to compute accumulated Net Profit / Loss
  let netProfit = 0;
  if (pnlLedgerIds.length > 0) {
    const pnlVoucherAgg = await Voucher.aggregate([
      { $match: voucherMatch },
      { $unwind: '$entries' },
      {
        $match: {
          'entries.ledger': { $in: pnlLedgerIds },
        },
      },
      {
        $group: {
          _id: '$entries.ledger',
          totalDebit: {
            $sum: {
              $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0],
            },
          },
          totalCredit: {
            $sum: {
              $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0],
            },
          },
        },
      },
    ]);

    const pnlMovementsMap = new Map();
    for (const row of pnlVoucherAgg) {
      if (row._id) {
        pnlMovementsMap.set(row._id.toString(), {
          totalDebit: Math.round((row.totalDebit || 0) * 100) / 100,
          totalCredit: Math.round((row.totalCredit || 0) * 100) / 100,
        });
      }
    }

    let totalIncome = 0;
    let totalExpenses = 0;

    for (const pLedger of pnlLedgers) {
      const pIdStr = pLedger._id.toString();
      const mov = pnlMovementsMap.get(pIdStr) || { totalDebit: 0, totalCredit: 0 };
      const nature = pLedger.group?.nature || 'Expenses';
      const openAmt = getLedgerOpeningForScope(pLedger, branchFilter).amount;
      const openType = pLedger.openingBalanceType || (nature === 'Income' ? 'Cr' : 'Dr');

      if (nature === 'Income') {
        const openSigned = openType === 'Cr' ? openAmt : -openAmt;
        const net = openSigned + mov.totalCredit - mov.totalDebit;
        totalIncome += net;
      } else {
        const openSigned = openType === 'Dr' ? openAmt : -openAmt;
        const net = openSigned + mov.totalDebit - mov.totalCredit;
        totalExpenses += net;
      }
    }

    netProfit = Math.round((totalIncome - totalExpenses) * 100) / 100;
  }

  // 7. Enrich BS Ledgers with closing balances, presentation reclassifications, and Dr/Cr classifications
  const enrichedLedgers = [];
  const ledgersByGroup = new Map();

  // Find system "Profit & Loss A/c" ledger
  let plLedgerDoc = bsLedgers.find((l) => l.isSystem && l.name.toLowerCase() === 'profit & loss a/c');

  // Pre-find relevant groups for presentation adjustments
  let bankODGroup = bsGroups.find(
    (g) => (g.name || '').toLowerCase() === 'bank od a/c' || (g.name || '').toLowerCase() === 'bank overdraft'
  );
  let loansLiabilityGroup = bsGroups.find((g) => (g.name || '').toLowerCase() === 'loans (liability)');
  if (!loansLiabilityGroup) {
    loansLiabilityGroup = bsGroups.find((g) => (g.name || '').toLowerCase() === 'current liabilities');
  }
  let bankAccountsGroup = bsGroups.find(
    (g) => (g.name || '').toLowerCase() === 'bank accounts'
  );

  let totalBankOverdraft = 0;

  for (const ledger of bsLedgers) {
    const lIdStr = ledger._id.toString();
    const mov = bsMovementsMap.get(lIdStr) || { totalDebit: 0, totalCredit: 0 };
    const group = ledger.group || {};
    const nature = group.nature || 'Assets';

    const openingAmt = getLedgerOpeningForScope(ledger, branchFilter).amount;
    const { closingBalance, closingBalanceType, closingSignedBalance } = calculateClosingBalance(
      openingAmt,
      ledger.openingBalanceType || (nature === 'Assets' ? 'Dr' : 'Cr'),
      mov.totalDebit,
      mov.totalCredit
    );

    // Is this a bank account ledger?
    const groupNameLower = (group.name || '').toLowerCase();
    const parentNameLower = (group.parent?.name || '').toLowerCase();
    const isBankAccount =
      nature === 'Assets' &&
      (groupNameLower === 'bank accounts' ||
        parentNameLower === 'bank accounts' ||
        groupNameLower.includes('bank account') ||
        group.code === 'BANK');

    // Is this a bank overdraft ledger (originally under Bank OD A/c)?
    const isBankODAccount =
      nature === 'Liabilities' &&
      (groupNameLower === 'bank od a/c' ||
        groupNameLower === 'bank od' ||
        groupNameLower === 'bank overdraft' ||
        parentNameLower === 'bank od a/c');

    // Is this the Profit & Loss A/c ledger?
    const isPLLedger = ledger.isSystem && ledger.name.toLowerCase() === 'profit & loss a/c';

    // Presentation target group and nature:
    let presentationGroupId = group._id ? group._id.toString() : 'unassigned';
    let presentationGroupName = group.name || 'Unassigned';
    let presentationNature = nature;
    let isReclassifiedToOverdraft = false;
    let normalAmount = 0;

    if (isBankAccount) {
      if (closingBalanceType === 'Cr' && closingBalance > 0) {
        // OVERDRAFT: Bank Account with Credit balance is presented under Liabilities as Bank Overdraft
        isReclassifiedToOverdraft = true;
        presentationNature = 'Liabilities';
        presentationGroupId = bankODGroup ? bankODGroup._id.toString() : 'virtual-bank-od';
        presentationGroupName = 'Bank Overdraft';
        normalAmount = closingBalance; // Credit balance is a positive liability
        totalBankOverdraft = Math.round((totalBankOverdraft + closingBalance) * 100) / 100;
      } else {
        // Normal Debit balance or zero balance stays in Bank Accounts (Assets)
        normalAmount = closingBalance;
      }
    } else if (isBankODAccount) {
      if (closingBalanceType === 'Dr' && closingBalance > 0) {
        // SURPLUS DEPOSIT: Bank OD with Debit balance is presented under Assets as Bank Accounts
        presentationNature = 'Assets';
        presentationGroupId = bankAccountsGroup
          ? bankAccountsGroup._id.toString()
          : (group._id ? group._id.toString() : 'unassigned');
        presentationGroupName = bankAccountsGroup ? bankAccountsGroup.name : 'Bank Accounts';
        normalAmount = closingBalance; // Debit balance is a positive asset
      } else {
        // Normal Credit balance in Bank OD stays in Liabilities
        presentationGroupName = 'Bank Overdraft';
        normalAmount = closingBalance;
        totalBankOverdraft = Math.round((totalBankOverdraft + closingBalance) * 100) / 100;
      }
    } else if (nature === 'Assets') {
      normalAmount = closingBalanceType === 'Dr' ? closingBalance : -closingBalance;
    } else {
      // Liabilities & Equity
      if (isPLLedger) {
        // Integrate current period net profit with any opening/retained P&L balance
        const retainedBase = closingBalanceType === 'Cr' ? closingBalance : -closingBalance;
        normalAmount = Math.round((retainedBase + netProfit) * 100) / 100;
      } else {
        normalAmount = closingBalanceType === 'Cr' ? closingBalance : -closingBalance;
      }
    }

    const openingType = ledger.openingBalanceType || (nature === 'Assets' ? 'Dr' : 'Cr');
    const openingSignedDr = openingType === 'Cr' ? -openingAmt : openingAmt;

    const enriched = {
      _id: ledger._id,
      name: ledger.name,
      alias: ledger.alias || '',
      code: ledger.code || '',
      group: ledger.group, // original master group preserved!
      groupId: presentationGroupId,
      groupName: presentationGroupName,
      nature: presentationNature,
      originalGroup: ledger.group,
      originalGroupId: group._id ? group._id.toString() : 'unassigned',
      originalGroupName: group.name || 'Unassigned',
      isBankOverdraft: isReclassifiedToOverdraft || isBankODAccount,
      openingBalance: openingAmt,
      openingBalanceType: openingType,
      openingSignedDr,
      totalDebit: mov.totalDebit,
      totalCredit: mov.totalCredit,
      closingBalance: Math.round(Math.abs(normalAmount) * 100) / 100,
      closingBalanceType:
        normalAmount >= 0
          ? presentationNature === 'Assets'
            ? 'Dr'
            : 'Cr'
          : presentationNature === 'Assets'
          ? 'Cr'
          : 'Dr',
      normalAmount,
      isSystem: Boolean(ledger.isSystem),
      isPLLedger,
      adjustmentAmount: isPLLedger ? netProfit : 0,
      currentPeriodNetProfit: isPLLedger ? netProfit : undefined,
    };

    enrichedLedgers.push(enriched);

    const gKey = presentationGroupId;
    if (!ledgersByGroup.has(gKey)) {
      ledgersByGroup.set(gKey, []);
    }
    ledgersByGroup.get(gKey).push(enriched);
  }

  // If company did not have a predefined "Profit & Loss A/c" ledger in DB,
  // find the "Capital Account" group and append the P&L as a virtual equity item
  if (!plLedgerDoc && netProfit !== 0) {
    const capitalGroup = bsGroups.find((g) => g.name === 'Capital Account') || bsGroups.find((g) => g.nature === 'Liabilities');
    if (capitalGroup) {
      const gKey = capitalGroup._id.toString();
      const virtualPL = {
        _id: 'virtual-pl',
        name: 'Profit & Loss A/c',
        alias: 'P&L A/c',
        code: 'PL',
        group: capitalGroup,
        groupId: gKey,
        groupName: capitalGroup.name,
        nature: 'Liabilities',
        originalGroup: capitalGroup,
        originalGroupId: gKey,
        originalGroupName: capitalGroup.name,
        openingBalance: 0,
        openingBalanceType: 'Cr',
        openingSignedDr: 0,
        totalDebit: 0,
        totalCredit: 0,
        closingBalance: Math.round(Math.abs(netProfit) * 100) / 100,
        closingBalanceType: netProfit >= 0 ? 'Cr' : 'Dr',
        normalAmount: netProfit,
        isSystem: true,
        isPLLedger: true,
        adjustmentAmount: netProfit,
        currentPeriodNetProfit: netProfit,
      };
      enrichedLedgers.push(virtualPL);
      if (!ledgersByGroup.has(gKey)) {
        ledgersByGroup.set(gKey, []);
      }
      ledgersByGroup.get(gKey).push(virtualPL);
    }
  }

  // 8. Build hierarchical group tree for Liabilities & Equity and Assets
  const groupMap = new Map();
  const rootLiabilitiesGroups = [];
  const rootAssetsGroups = [];

  for (const g of bsGroups) {
    const gIdStr = g._id.toString();
    const directLedgers = ledgersByGroup.get(gIdStr) || [];
    const directTotal = Math.round(
      directLedgers.reduce((sum, l) => sum + l.normalAmount, 0) * 100
    ) / 100;
    const directTotalDebit = Math.round(
      directLedgers.reduce((sum, l) => sum + (Number(l.totalDebit) || 0), 0) * 100
    ) / 100;
    const directTotalCredit = Math.round(
      directLedgers.reduce((sum, l) => sum + (Number(l.totalCredit) || 0), 0) * 100
    ) / 100;
    const directOpeningSignedDr = Math.round(
      directLedgers.reduce((sum, l) => sum + (Number(l.openingSignedDr) || 0), 0) * 100
    ) / 100;
    const directAdjustmentAmount = Math.round(
      directLedgers.reduce((sum, l) => sum + (Number(l.adjustmentAmount) || 0), 0) * 100
    ) / 100;

    const isOD =
      (g.name || '').toLowerCase() === 'bank od a/c' ||
      (g.name || '').toLowerCase() === 'bank overdraft';
    const groupName = isOD ? 'Bank Overdraft' : g.name;
    const groupAlias = isOD
      ? (g.name !== 'Bank Overdraft' ? g.name : (g.alias || 'Bank OD A/c'))
      : (g.alias || '');

    groupMap.set(gIdStr, {
      _id: g._id,
      name: groupName,
      originalName: g.name,
      alias: groupAlias,
      code: g.code || (isOD ? 'BANKOD' : ''),
      nature: g.nature,
      parent: g.parent,
      parentId: g.parent?._id ? g.parent._id.toString() : (g.parent ? g.parent.toString() : null),
      isSystem: Boolean(g.isSystem),
      level: 0,
      subgroups: [],
      ledgers: directLedgers,
      directLedgersCount: directLedgers.length,
      totalLedgersCount: directLedgers.length,
      directTotal,
      totalAmount: directTotal,
      directOpeningSignedDr,
      openingSignedDr: directOpeningSignedDr,
      openingBalance: Math.round(Math.abs(directOpeningSignedDr) * 100) / 100,
      openingBalanceType:
        directOpeningSignedDr > 0 ? 'Dr' : directOpeningSignedDr < 0 ? 'Cr' : (g.nature === 'Assets' ? 'Dr' : 'Cr'),
      directTotalDebit,
      totalDebit: directTotalDebit,
      directTotalCredit,
      totalCredit: directTotalCredit,
      directAdjustmentAmount,
      adjustmentAmount: directAdjustmentAmount,
      closingBalance: Math.round(Math.abs(directTotal) * 100) / 100,
      closingBalanceType:
        directTotal > 0
          ? g.nature === 'Assets'
            ? 'Dr'
            : 'Cr'
          : directTotal < 0
          ? g.nature === 'Assets'
            ? 'Cr'
            : 'Dr'
          : g.nature === 'Assets'
          ? 'Dr'
          : 'Cr',
    });
  }

  // If virtual-bank-od was needed because bankODGroup didn't exist in bsGroups
  if (!bankODGroup && ledgersByGroup.has('virtual-bank-od')) {
    const odLedgers = ledgersByGroup.get('virtual-bank-od') || [];
    const directTotal = Math.round(
      odLedgers.reduce((sum, l) => sum + l.normalAmount, 0) * 100
    ) / 100;
    const directTotalDebit = Math.round(
      odLedgers.reduce((sum, l) => sum + (Number(l.totalDebit) || 0), 0) * 100
    ) / 100;
    const directTotalCredit = Math.round(
      odLedgers.reduce((sum, l) => sum + (Number(l.totalCredit) || 0), 0) * 100
    ) / 100;
    const directOpeningSignedDr = Math.round(
      odLedgers.reduce((sum, l) => sum + (Number(l.openingSignedDr) || 0), 0) * 100
    ) / 100;
    const virtualODNode = {
      _id: 'virtual-bank-od',
      name: 'Bank Overdraft',
      originalName: 'Bank Overdraft',
      alias: 'Bank OD A/c',
      code: 'BANKOD',
      nature: 'Liabilities',
      parent: loansLiabilityGroup ? loansLiabilityGroup._id : null,
      parentId: loansLiabilityGroup ? loansLiabilityGroup._id.toString() : null,
      isSystem: true,
      level: 0,
      subgroups: [],
      ledgers: odLedgers,
      directLedgersCount: odLedgers.length,
      totalLedgersCount: odLedgers.length,
      directTotal,
      totalAmount: directTotal,
      directOpeningSignedDr,
      openingSignedDr: directOpeningSignedDr,
      openingBalance: Math.round(Math.abs(directOpeningSignedDr) * 100) / 100,
      openingBalanceType: directOpeningSignedDr > 0 ? 'Dr' : 'Cr',
      directTotalDebit,
      totalDebit: directTotalDebit,
      directTotalCredit,
      totalCredit: directTotalCredit,
      directAdjustmentAmount: 0,
      adjustmentAmount: 0,
      closingBalance: Math.round(Math.abs(directTotal) * 100) / 100,
      closingBalanceType: directTotal >= 0 ? 'Cr' : 'Dr',
    };
    groupMap.set('virtual-bank-od', virtualODNode);
    if (loansLiabilityGroup && groupMap.has(loansLiabilityGroup._id.toString())) {
      groupMap.get(loansLiabilityGroup._id.toString()).subgroups.push(virtualODNode);
    } else {
      rootLiabilitiesGroups.push(virtualODNode);
    }
  }

  // Link children to parents
  for (const g of bsGroups) {
    const gIdStr = g._id.toString();
    const node = groupMap.get(gIdStr);
    const parentId = node.parentId;

    if (parentId && groupMap.has(parentId)) {
      const parentNode = groupMap.get(parentId);
      parentNode.subgroups.push(node);
    } else {
      if (node.nature === 'Liabilities') {
        rootLiabilitiesGroups.push(node);
      } else {
        rootAssetsGroups.push(node);
      }
    }
  }

  // Bottom-up recursive rollup of group totals & opening/debit/credit/closing breakdown
  function rollupGroup(node, currentLevel = 0) {
    node.level = currentLevel;
    let subTotal = 0;
    let subCount = 0;
    let subDebit = 0;
    let subCredit = 0;
    let subOpenSignedDr = 0;
    let subAdjustment = 0;

    for (const child of node.subgroups) {
      rollupGroup(child, currentLevel + 1);
      subTotal += child.totalAmount;
      subCount += child.totalLedgersCount;
      subDebit += child.totalDebit || 0;
      subCredit += child.totalCredit || 0;
      subOpenSignedDr += child.openingSignedDr || 0;
      subAdjustment += child.adjustmentAmount || 0;
    }

    node.totalLedgersCount = node.directLedgersCount + subCount;
    node.totalAmount = Math.round((node.directTotal + subTotal) * 100) / 100;
    node.totalDebit = Math.round(((node.directTotalDebit || 0) + subDebit) * 100) / 100;
    node.totalCredit = Math.round(((node.directTotalCredit || 0) + subCredit) * 100) / 100;
    node.openingSignedDr = Math.round(((node.directOpeningSignedDr || 0) + subOpenSignedDr) * 100) / 100;
    node.openingBalance = Math.round(Math.abs(node.openingSignedDr) * 100) / 100;
    node.openingBalanceType =
      node.openingSignedDr > 0
        ? 'Dr'
        : node.openingSignedDr < 0
        ? 'Cr'
        : node.nature === 'Assets'
        ? 'Dr'
        : 'Cr';
    node.adjustmentAmount = Math.round(((node.directAdjustmentAmount || 0) + subAdjustment) * 100) / 100;
    node.closingBalance = Math.round(Math.abs(node.totalAmount) * 100) / 100;
    node.closingBalanceType =
      node.totalAmount > 0
        ? node.nature === 'Assets'
          ? 'Dr'
          : 'Cr'
        : node.totalAmount < 0
        ? node.nature === 'Assets'
          ? 'Cr'
          : 'Dr'
        : node.nature === 'Assets'
        ? 'Dr'
        : 'Cr';
  }

  for (const root of rootLiabilitiesGroups) {
    rollupGroup(root, 0);
  }
  for (const root of rootAssetsGroups) {
    rollupGroup(root, 0);
  }

  // Sort groups:
  // Liabilities side: Capital Account first, then Loans, Current Liabilities, etc.
  const liabilitiesOrder = { 'Capital Account': 1, 'Loans (Liability)': 2, 'Current Liabilities': 3, 'Branch / Divisions': 4, 'Suspense A/c': 5 };
  rootLiabilitiesGroups.sort((a, b) => {
    const ordA = liabilitiesOrder[a.name] || 99;
    const ordB = liabilitiesOrder[b.name] || 99;
    if (ordA !== ordB) return ordA - ordB;
    return a.name.localeCompare(b.name);
  });

  // Assets side: Fixed Assets first, Investments, Current Assets, etc.
  const assetsOrder = { 'Fixed Assets': 1, Investments: 2, 'Current Assets': 3, 'Misc. Expenses (ASSET)': 4 };
  rootAssetsGroups.sort((a, b) => {
    const ordA = assetsOrder[a.name] || 99;
    const ordB = assetsOrder[b.name] || 99;
    if (ordA !== ordB) return ordA - ordB;
    return a.name.localeCompare(b.name);
  });

  // 9. Calculate Totals & Balance Status
  // Total Assets
  const totalAssets = Math.round(
    rootAssetsGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  // Separate Equity (Capital Account & Reserves) from external Liabilities
  const equityGroups = rootLiabilitiesGroups.filter((g) => g.name === 'Capital Account' || g.name === 'Reserves & Surplus');
  const externalLiabilityGroups = rootLiabilitiesGroups.filter((g) => g.name !== 'Capital Account' && g.name !== 'Reserves & Surplus');

  const totalEquity = Math.round(
    equityGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const totalExternalLiabilities = Math.round(
    externalLiabilityGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const totalLiabilitiesAndEquity = Math.round(
    rootLiabilitiesGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const difference = Math.round((totalAssets - totalLiabilitiesAndEquity) * 100) / 100;
  const isBalanced = Math.abs(difference) < 0.005;

  // Format asOnDate display string
  const asOnDateStr = cutoffDate ? cutoffDate.toISOString().split('T')[0] : 'All Dates (Current Date)';
  const displayAsOnDate = cutoffDate
    ? cutoffDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'All Dates';

  return {
    company: {
      _id: company._id,
      name: company.name,
      mailingName: company.mailingName || company.name,
      financialYearFrom: company.financialYearFrom,
      booksBeginningFrom: company.booksBeginningFrom,
      currencySymbol: company.currencySymbol || '₹',
      currencyCode: company.currencyCode || 'INR',
    },
    period: {
      asOnDate: cutoffDate ? asOnDateStr : null,
      displayAsOnDate,
      financialYear: fyApplied || null,
    },
    summary: {
      totalAssets,
      totalLiabilities: totalExternalLiabilities,
      totalEquity,
      totalLiabilitiesAndEquity,
      difference,
      isBalanced,
      accumulatedNetProfit: netProfit,
      isProfit: netProfit >= 0,
      bankOverdraft: totalBankOverdraft,
    },
    liabilitiesAndEquity: {
      equityGroups,
      liabilityGroups: externalLiabilityGroups,
      allGroups: rootLiabilitiesGroups,
      totalEquity,
      totalLiabilities: totalExternalLiabilities,
      total: totalLiabilitiesAndEquity,
      bankOverdraft: totalBankOverdraft,
    },
    assets: {
      allGroups: rootAssetsGroups,
      total: totalAssets,
    },
    flatLedgers: enrichedLedgers,
  };
}

export default {
  getBalanceSheet,
};

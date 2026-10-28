import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Transaction from '../models/Transaction.js';
import Voucher from '../models/Voucher.js';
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

  if (referencingTransaction || (await Voucher.findOne({ company: companyId, 'entries.ledger': ledgerId }))) {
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

/**
 * Builds the complete Chart of Accounts hierarchical tree for a company:
 * - Predefined and custom accounting groups preserving parent-child relationships
 * - Child ledgers nested directly under each group
 * - Direct + recursive ledger count rollups
 * - Debit and Credit opening balance rollups
 */
export async function buildChartOfAccountsHierarchy(companyId) {
  // Ensure predefined groups and ledgers exist for this company
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);

  const [groups, ledgers] = await Promise.all([
    AccountingGroup.find({ company: companyId })
      .populate('parent', 'name nature affectsGrossProfit isSystem')
      .sort({ isSystem: -1, name: 1 })
      .lean(),
    Ledger.find({ company: companyId })
      .sort({ isSystem: -1, name: 1 })
      .lean(),
  ]);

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
      description: g.description || '',
      level: 0,
      path: g.name,
      subgroups: [],
      ledgers: directLedgers,
      directLedgersCount: directLedgers.length,
      totalLedgersCount: directLedgers.length,
      totalDr: directLedgers.reduce((sum, l) => sum + (l.openingBalanceType === 'Dr' ? (Number(l.openingBalance) || 0) : 0), 0),
      totalCr: directLedgers.reduce((sum, l) => sum + (l.openingBalanceType === 'Cr' ? (Number(l.openingBalance) || 0) : 0), 0),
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

  // Bottom-up rollup for totalLedgersCount, totalDr, totalCr
  const rollup = (node) => {
    let subLedgerCount = 0;
    let subDr = 0;
    let subCr = 0;

    for (const child of node.subgroups) {
      rollup(child);
      subLedgerCount += child.totalLedgersCount;
      subDr += child.totalDr;
      subCr += child.totalCr;
    }

    node.totalLedgersCount = node.directLedgersCount + subLedgerCount;
    node.totalDr = Math.round((node.totalDr + subDr) * 100) / 100;
    node.totalCr = Math.round((node.totalCr + subCr) * 100) / 100;
  };

  // Canonical sort: System first, then alphabetical
  const sortTreeNodes = (nodes) => {
    nodes.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.subgroups && n.subgroups.length > 0) {
        sortTreeNodes(n.subgroups);
      }
    }
  };

  roots.forEach(rollup);
  sortTreeNodes(roots);

  const stats = await calculateLedgerStats(companyId);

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
    existingLedgerMap.set(l.name.trim().toLowerCase(), l);
  }

  const seenInFileNames = new Set();
  const previewRows = [];
  let validCount = 0;
  let errorCount = 0;
  let conflictCount = 0;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const row = rawRows[idx];
    const errors = [];
    const warnings = [];

    const rawName = String(row.name ?? row['Ledger Name'] ?? row['ledgerName'] ?? '').trim();
    const rawGroup = String(row.group ?? row['Accounting Group'] ?? row['Under'] ?? row['groupName'] ?? '').trim();
    const rawAlias = String(row.alias ?? row['Alias'] ?? '').trim();
    const rawCode = String(row.code ?? row['Ledger Code'] ?? row['code'] ?? '').trim();
    const rawBalance = row.openingBalance ?? row['Opening Balance'] ?? row['balance'] ?? 0;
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
    const nameLower = rawName.toLowerCase();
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
    const numBalance = parseFloat(rawBalance);
    if (isNaN(numBalance) || numBalance < 0) {
      errors.push('Opening Balance must be a valid non-negative number.');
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
        openingBalance: isNaN(numBalance) ? 0 : Math.max(0, numBalance),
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
export async function executeImportLedgers(companyId, previewResult, options = {}) {
  const {
    conflictPolicy = 'skip', // 'skip' | 'update' | 'error'
    errorPolicy = 'import_valid', // 'import_valid' | 'reject_all'
  } = options;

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
              $set: {
                group: parsedData.groupId,
                alias: parsedData.alias,
                code: parsedData.code,
                openingBalance: parsedData.openingBalance,
                openingBalanceType: parsedData.openingBalanceType,
                mailingDetails: parsedData.mailingDetails,
                taxDetails: parsedData.taxDetails,
                bankingDetails: parsedData.bankingDetails,
                maintainBalancesBillByBill: parsedData.maintainBalancesBillByBill,
                defaultCreditPeriod: parsedData.defaultCreditPeriod,
              },
            }
          );
          updatedCount++;
        } catch (err) {
          failureErrors.push({ row: item.rowIndex, name: parsedData.name, message: err.message });
        }
        continue;
      }
    }

    // Create new ledger
    try {
      await Ledger.create({
        company: companyId,
        name: parsedData.name,
        alias: parsedData.alias,
        code: parsedData.code,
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
      createdCount++;
    } catch (err) {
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

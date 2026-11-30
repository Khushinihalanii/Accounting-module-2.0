import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Vendor from '../models/Vendor.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Branch from '../models/Branch.js';

/**
 * Normalise boolean values from various formats (yes/no, true/false, 1/0)
 */
function parseBoolean(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  const s = String(val).trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === 'y' || s === '1';
}

/**
 * Validate and preview import data before committing to database
 */
export async function validateAndPreviewImport({ companyId, importType, rows = [], options = {} }) {
  const compId = new mongoose.Types.ObjectId(companyId);

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('No rows provided for import validation.');
  }

  const previewRows = [];
  let validCount = 0;
  let warningCount = 0;
  let errorCount = 0;

  if (importType === 'customers') {
    // Load existing customers for duplicate checks
    const [existingCustomers, existingLedgers] = await Promise.all([
      Customer.find({ company: compId }).select('customerCode name gstin isMainBuyer').lean(),
      Ledger.find({ company: compId }).select('code name').lean(),
    ]);

    const codeSet = new Set(existingCustomers.map((c) => (c.customerCode || '').toUpperCase()));
    const nameSet = new Set(existingCustomers.map((c) => (c.name || '').toLowerCase()));
    const gstinSet = new Set(existingCustomers.filter((c) => c.gstin).map((c) => c.gstin.toUpperCase()));

    // Track rows inside current batch for internal duplicates and main buyer lookups
    const batchCodeMap = new Map();
    const batchMainBuyerCodes = new Set(
      existingCustomers.filter((c) => c.isMainBuyer).map((c) => (c.customerCode || '').toUpperCase())
    );

    // Pass 1: Identify Main Buyers in current batch
    rows.forEach((r, idx) => {
      const isMain = parseBoolean(r.isMainBuyer, false);
      const code = (r.customerCode || r.code || `CUST-BATCH-${idx + 1}`).trim().toUpperCase();
      if (isMain) {
        batchMainBuyerCodes.add(code);
      }
    });

    // Pass 2: Row-level validation
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 1;
      const issues = [];
      let status = 'valid';

      const code = (row.customerCode || row.code || '').trim().toUpperCase();
      const name = (row.name || row.customerName || '').trim();
      const gstin = (row.gstin || row.taxNumber || '').trim().toUpperCase();
      const pan = (row.pan || row.panNumber || '').trim().toUpperCase();
      const isMain = parseBoolean(row.isMainBuyer, false);
      const mainBuyerCode = (row.mainBuyerCode || '').trim().toUpperCase();
      const creditLimit = Math.max(0, parseFloat(row.creditLimit) || 0);
      const openingBalance = Math.max(0, parseFloat(row.openingBalance) || 0);
      const openingBalanceType = (row.openingBalanceType || 'Dr').trim() === 'Cr' ? 'Cr' : 'Dr';
      const territory = (row.territory || '').trim();
      const subBuyerType = (row.subBuyerType || 'Branch').trim();

      if (!name) {
        issues.push({ severity: 'error', message: 'Customer name is required' });
        status = 'error';
      }

      if (code) {
        if (codeSet.has(code)) {
          if (options.updateExisting) {
            issues.push({ severity: 'warning', message: `Customer code "${code}" exists; will update record` });
            if (status !== 'error') status = 'warning';
          } else {
            issues.push({ severity: 'error', message: `Duplicate customer code "${code}" already exists in database` });
            status = 'error';
          }
        }
        if (batchCodeMap.has(code)) {
          issues.push({ severity: 'error', message: `Duplicate code "${code}" repeats in row #${batchCodeMap.get(code)}` });
          status = 'error';
        } else {
          batchCodeMap.set(code, rowNum);
        }
      }

      if (gstin) {
        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
          issues.push({ severity: 'warning', message: `GSTIN "${gstin}" does not conform to standard 15-digit format` });
          if (status !== 'error') status = 'warning';
        }
      }

      // Check hierarchy parent
      if (!isMain && mainBuyerCode) {
        if (!batchMainBuyerCodes.has(mainBuyerCode)) {
          issues.push({
            severity: 'warning',
            message: `Referenced Main Buyer code "${mainBuyerCode}" was not found in DB or file. Will import as standalone.`,
          });
          if (status !== 'error') status = 'warning';
        }
      }

      if (status === 'valid') validCount++;
      else if (status === 'warning') warningCount++;
      else errorCount++;

      previewRows.push({
        rowNumber: rowNum,
        status,
        issues,
        data: {
          customerCode: code,
          name,
          gstin,
          pan,
          isMainBuyer: isMain,
          mainBuyerCode: isMain ? '' : mainBuyerCode,
          subBuyerType: isMain ? 'Direct' : subBuyerType,
          territory,
          creditLimit,
          openingBalance,
          openingBalanceType,
          email: (row.email || '').trim().toLowerCase(),
          mobile: (row.mobile || row.phone || '').trim(),
          city: (row.city || '').trim(),
          state: (row.state || '').trim(),
        },
      });
    }
  } else if (importType === 'vendors') {
    // Validate vendors
    const existingVendors = await Vendor.find({ company: compId }).select('vendorCode name gstin').lean();
    const codeSet = new Set(existingVendors.map((v) => (v.vendorCode || '').toUpperCase()));
    const batchCodeMap = new Map();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 1;
      const issues = [];
      let status = 'valid';

      const code = (row.vendorCode || row.code || '').trim().toUpperCase();
      const name = (row.name || row.vendorName || '').trim();
      const gstin = (row.gstin || row.taxNumber || '').trim().toUpperCase();
      const pan = (row.pan || row.panNumber || '').trim().toUpperCase();
      const tdsApplicable = parseBoolean(row.tdsApplicable, false);
      const tdsSection = (row.tdsSection || '194C').trim();
      const tdsRate = Math.max(0, parseFloat(row.tdsRate) || (tdsApplicable ? 2 : 0));
      const openingBalance = Math.max(0, parseFloat(row.openingBalance) || 0);
      const openingBalanceType = (row.openingBalanceType || 'Cr').trim() === 'Dr' ? 'Dr' : 'Cr';

      if (!name) {
        issues.push({ severity: 'error', message: 'Vendor name is required' });
        status = 'error';
      }

      if (code) {
        if (codeSet.has(code)) {
          if (options.updateExisting) {
            issues.push({ severity: 'warning', message: `Vendor code "${code}" exists; will update record` });
            if (status !== 'error') status = 'warning';
          } else {
            issues.push({ severity: 'error', message: `Duplicate vendor code "${code}" already exists in database` });
            status = 'error';
          }
        }
        if (batchCodeMap.has(code)) {
          issues.push({ severity: 'error', message: `Duplicate code "${code}" repeats in row #${batchCodeMap.get(code)}` });
          status = 'error';
        } else {
          batchCodeMap.set(code, rowNum);
        }
      }

      if (status === 'valid') validCount++;
      else if (status === 'warning') warningCount++;
      else errorCount++;

      previewRows.push({
        rowNumber: rowNum,
        status,
        issues,
        data: {
          vendorCode: code,
          name,
          gstin,
          pan,
          tdsApplicable,
          tdsSection: tdsApplicable ? tdsSection : 'None',
          tdsRate: tdsApplicable ? tdsRate : 0,
          openingBalance,
          openingBalanceType,
          email: (row.email || '').trim().toLowerCase(),
          mobile: (row.mobile || row.phone || '').trim(),
          city: (row.city || '').trim(),
          state: (row.state || '').trim(),
        },
      });
    }
  } else if (importType === 'opening_balances') {
    // Validate ledger opening balance batch
    const existingLedgers = await Ledger.find({ company: compId }).select('code name group openingBalance openingBalanceType').lean();
    const ledgerByCode = new Map(existingLedgers.filter((l) => l.code).map((l) => [l.code.toUpperCase(), l]));
    const ledgerByName = new Map(existingLedgers.map((l) => [l.name.toLowerCase().trim(), l]));

    let totalDr = 0;
    let totalCr = 0;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 1;
      const issues = [];
      let status = 'valid';

      const code = (row.code || row.ledgerCode || '').trim().toUpperCase();
      const name = (row.name || row.ledgerName || '').trim();
      const amount = Math.max(0, parseFloat(row.openingBalance || row.amount || row.balance) || 0);
      const type = (row.openingBalanceType || row.type || row.drCr || 'Dr').trim().toLowerCase() === 'cr' ? 'Cr' : 'Dr';

      let matchedLedger = null;
      if (code && ledgerByCode.has(code)) {
        matchedLedger = ledgerByCode.get(code);
      } else if (name && ledgerByName.has(name.toLowerCase())) {
        matchedLedger = ledgerByName.get(name.toLowerCase());
      }

      if (!matchedLedger) {
        issues.push({ severity: 'error', message: `Ledger "${name || code}" not found in Chart of Accounts` });
        status = 'error';
      }

      if (type === 'Dr') totalDr += amount;
      else totalCr += amount;

      if (status === 'valid') validCount++;
      else if (status === 'warning') warningCount++;
      else errorCount++;

      previewRows.push({
        rowNumber: rowNum,
        status,
        issues,
        data: {
          ledgerId: matchedLedger?._id || null,
          ledgerCode: code || matchedLedger?.code || '',
          ledgerName: matchedLedger?.name || name,
          openingBalance: amount,
          openingBalanceType: type,
        },
      });
    }
  }

  return {
    importType,
    totalRows: rows.length,
    validCount,
    warningCount,
    errorCount,
    previewRows,
  };
}

/**
 * Execute batch import for validated rows
 */
export async function executeBatchImport({ companyId, importType, validatedRows = [], options = {}, userId = null }) {
  const compId = new mongoose.Types.ObjectId(companyId);

  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const errors = [];

  // Filter eligible rows: import 'valid' and 'warning' rows unless skipErrors is false
  const eligibleRows = validatedRows.filter((r) => r.status === 'valid' || r.status === 'warning');

  if (importType === 'customers') {
    // 1. Resolve Sundry Debtors accounting group
    let debtorsGroup = await AccountingGroup.findOne({
      company: compId,
      name: { $regex: /^sundry debtors$/i },
    });
    if (!debtorsGroup) {
      debtorsGroup = await AccountingGroup.findOne({
        company: compId,
        nature: 'Asset',
      });
    }

    // Step A: Insert / update all Main Buyers first so sub-buyers can resolve parent IDs
    const mainBuyerRows = eligibleRows.filter((r) => r.data.isMainBuyer);
    const subBuyerRows = eligibleRows.filter((r) => !r.data.isMainBuyer);

    const savedMainBuyerMap = new Map();

    for (const r of mainBuyerRows) {
      try {
        const d = r.data;
        let customerDoc = await Customer.findOne({ company: compId, customerCode: d.customerCode });

        if (customerDoc && options.updateExisting) {
          customerDoc.name = d.name;
          customerDoc.gstin = d.gstin;
          customerDoc.pan = d.pan;
          customerDoc.isMainBuyer = true;
          customerDoc.mainBuyerId = null;
          customerDoc.subBuyerType = 'Direct';
          customerDoc.territory = d.territory || customerDoc.territory;
          customerDoc.creditLimit = d.creditLimit;
          customerDoc.openingBalance = d.openingBalance;
          customerDoc.openingBalanceType = d.openingBalanceType;
          customerDoc.email = d.email || customerDoc.email;
          customerDoc.mobile = d.mobile || customerDoc.mobile;
          await customerDoc.save();
          savedMainBuyerMap.set(d.customerCode, customerDoc._id);
          updatedCount++;
        } else if (!customerDoc) {
          // Create ledger under Sundry Debtors
          let ledgerDoc = await Ledger.findOne({ company: compId, name: d.name });
          if (!ledgerDoc) {
            ledgerDoc = new Ledger({
              company: compId,
              name: d.name,
              code: d.customerCode,
              group: debtorsGroup?._id,
              accountType: 'Customer',
              openingBalance: d.openingBalance,
              openingBalanceType: d.openingBalanceType,
              creditLimit: d.creditLimit,
              createdBy: userId,
            });
            await ledgerDoc.save();
          }

          customerDoc = new Customer({
            company: compId,
            customerCode: d.customerCode,
            name: d.name,
            gstin: d.gstin,
            pan: d.pan,
            isMainBuyer: true,
            mainBuyerId: null,
            subBuyerType: 'Direct',
            territory: d.territory,
            creditLimit: d.creditLimit,
            openingBalance: d.openingBalance,
            openingBalanceType: d.openingBalanceType,
            email: d.email,
            mobile: d.mobile,
            ledger: ledgerDoc._id,
            createdBy: userId,
          });
          await customerDoc.save();
          savedMainBuyerMap.set(d.customerCode, customerDoc._id);
          insertedCount++;
        } else {
          skippedCount++;
        }
      } catch (err) {
        errors.push({ rowNumber: r.rowNumber, error: err.message });
      }
    }

    // Step B: Insert / update Sub-Buyers
    for (const r of subBuyerRows) {
      try {
        const d = r.data;
        let parentId = null;

        if (d.mainBuyerCode) {
          if (savedMainBuyerMap.has(d.mainBuyerCode)) {
            parentId = savedMainBuyerMap.get(d.mainBuyerCode);
          } else {
            const foundParent = await Customer.findOne({ company: compId, customerCode: d.mainBuyerCode });
            if (foundParent) parentId = foundParent._id;
          }
        }

        let customerDoc = await Customer.findOne({ company: compId, customerCode: d.customerCode });

        if (customerDoc && options.updateExisting) {
          customerDoc.name = d.name;
          customerDoc.gstin = d.gstin;
          customerDoc.pan = d.pan;
          customerDoc.isMainBuyer = false;
          customerDoc.mainBuyerId = parentId;
          customerDoc.subBuyerType = d.subBuyerType || 'Branch';
          customerDoc.territory = d.territory || customerDoc.territory;
          customerDoc.creditLimit = d.creditLimit;
          customerDoc.openingBalance = d.openingBalance;
          customerDoc.openingBalanceType = d.openingBalanceType;
          await customerDoc.save();
          updatedCount++;
        } else if (!customerDoc) {
          let ledgerDoc = await Ledger.findOne({ company: compId, name: d.name });
          if (!ledgerDoc) {
            ledgerDoc = new Ledger({
              company: compId,
              name: d.name,
              code: d.customerCode,
              group: debtorsGroup?._id,
              accountType: 'Customer',
              openingBalance: d.openingBalance,
              openingBalanceType: d.openingBalanceType,
              creditLimit: d.creditLimit,
              createdBy: userId,
            });
            await ledgerDoc.save();
          }

          customerDoc = new Customer({
            company: compId,
            customerCode: d.customerCode,
            name: d.name,
            gstin: d.gstin,
            pan: d.pan,
            isMainBuyer: false,
            mainBuyerId: parentId,
            subBuyerType: d.subBuyerType || 'Branch',
            territory: d.territory,
            creditLimit: d.creditLimit,
            openingBalance: d.openingBalance,
            openingBalanceType: d.openingBalanceType,
            email: d.email,
            mobile: d.mobile,
            ledger: ledgerDoc._id,
            createdBy: userId,
          });
          await customerDoc.save();
          insertedCount++;
        } else {
          skippedCount++;
        }
      } catch (err) {
        errors.push({ rowNumber: r.rowNumber, error: err.message });
      }
    }
  } else if (importType === 'vendors') {
    let creditorsGroup = await AccountingGroup.findOne({
      company: compId,
      name: { $regex: /^sundry creditors$/i },
    });
    if (!creditorsGroup) {
      creditorsGroup = await AccountingGroup.findOne({
        company: compId,
        nature: 'Liability',
      });
    }

    for (const r of eligibleRows) {
      try {
        const d = r.data;
        let vendorDoc = await Vendor.findOne({ company: compId, vendorCode: d.vendorCode });

        if (vendorDoc && options.updateExisting) {
          vendorDoc.name = d.name;
          vendorDoc.gstin = d.gstin;
          vendorDoc.pan = d.pan;
          vendorDoc.tdsApplicable = d.tdsApplicable;
          vendorDoc.tdsSection = d.tdsSection;
          vendorDoc.tdsRate = d.tdsRate;
          vendorDoc.openingBalance = d.openingBalance;
          vendorDoc.openingBalanceType = d.openingBalanceType;
          await vendorDoc.save();
          updatedCount++;
        } else if (!vendorDoc) {
          let ledgerDoc = await Ledger.findOne({ company: compId, name: d.name });
          if (!ledgerDoc) {
            ledgerDoc = new Ledger({
              company: compId,
              name: d.name,
              code: d.vendorCode,
              group: creditorsGroup?._id,
              accountType: 'Vendor',
              openingBalance: d.openingBalance,
              openingBalanceType: d.openingBalanceType,
              createdBy: userId,
            });
            await ledgerDoc.save();
          }

          vendorDoc = new Vendor({
            company: compId,
            vendorCode: d.vendorCode,
            name: d.name,
            gstin: d.gstin,
            pan: d.pan,
            tdsApplicable: d.tdsApplicable,
            tdsSection: d.tdsSection,
            tdsRate: d.tdsRate,
            openingBalance: d.openingBalance,
            openingBalanceType: d.openingBalanceType,
            email: d.email,
            mobile: d.mobile,
            ledger: ledgerDoc._id,
            createdBy: userId,
          });
          await vendorDoc.save();
          insertedCount++;
        } else {
          skippedCount++;
        }
      } catch (err) {
        errors.push({ rowNumber: r.rowNumber, error: err.message });
      }
    }
  } else if (importType === 'opening_balances') {
    for (const r of eligibleRows) {
      try {
        const d = r.data;
        if (!d.ledgerId) {
          skippedCount++;
          continue;
        }

        await Ledger.updateOne(
          { _id: d.ledgerId, company: compId },
          {
            $set: {
              openingBalance: d.openingBalance,
              openingBalanceType: d.openingBalanceType,
              updatedBy: userId,
            },
          }
        );
        updatedCount++;
      } catch (err) {
        errors.push({ rowNumber: r.rowNumber, error: err.message });
      }
    }
  }

  return {
    importType,
    totalEligible: eligibleRows.length,
    insertedCount,
    updatedCount,
    skippedCount,
    errorCount: errors.length,
    errors,
  };
}

import mongoose from 'mongoose';
import Employee from '../models/Employee.js';
import Vendor from '../models/Vendor.js';
import Warehouse from '../models/Warehouse.js';
import CostCentre from '../models/CostCentre.js';
import OperationalBatch from '../models/OperationalBatch.js';
import ServiceChargeOther from '../models/ServiceChargeOther.js';
import StockItem from '../models/StockItem.js';
import UnitOfMeasurement from '../models/UnitOfMeasurement.js';
import ItemCategory from '../models/ItemCategory.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Ledger from '../models/Ledger.js';
import CostCategory from '../models/CostCategory.js';
import Budget from '../models/Budget.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import BranchGroup from '../models/BranchGroup.js';
import Branch from '../models/Branch.js';
import {
  MASTER_CODE_CONFIG,
  ensureMasterSequenceIndexes,
  allocateNextCode,
  syncSequenceFloor,
} from './codeGeneratorService.js';

function getLedgerPrefix(accountType) {
  switch (accountType) {
    case 'Customer':
      return 'CUST';
    case 'Vendor':
      return 'VEND';
    case 'Bank':
      return 'BANK';
    case 'Cash':
      return 'CASH';
    case 'Employee':
      return 'EMP';
    default:
      return 'ACC';
  }
}

export const MASTER_REGISTRY = [
  { key: 'Employee', model: Employee, branchField: 'branchId', ...MASTER_CODE_CONFIG.Employee },
  { key: 'Party', model: Vendor, branchField: 'branchId', ...MASTER_CODE_CONFIG.Party },
  { key: 'Warehouse', model: Warehouse, branchField: 'branch', ...MASTER_CODE_CONFIG.Warehouse },
  { key: 'CostCentre', model: CostCentre, branchField: 'branch', ...MASTER_CODE_CONFIG.CostCentre },
  { key: 'OperationalBatch', model: OperationalBatch, branchField: 'branch', ...MASTER_CODE_CONFIG.OperationalBatch },
  { key: 'ServiceChargeOther', model: ServiceChargeOther, branchField: 'branch', ...MASTER_CODE_CONFIG.ServiceChargeOther },
  { key: 'StockItem', model: StockItem, branchField: null, ...MASTER_CODE_CONFIG.StockItem },
  { key: 'UnitOfMeasurement', model: UnitOfMeasurement, branchField: null, ...MASTER_CODE_CONFIG.UnitOfMeasurement },
  { key: 'ItemCategory', model: ItemCategory, branchField: null, ...MASTER_CODE_CONFIG.ItemCategory },
  { key: 'AccountingGroup', model: AccountingGroup, branchField: null, ...MASTER_CODE_CONFIG.AccountingGroup },
  { key: 'Ledger', model: Ledger, branchField: null, ...MASTER_CODE_CONFIG.Ledger },
  { key: 'CostCategory', model: CostCategory, branchField: null, ...MASTER_CODE_CONFIG.CostCategory },
  { key: 'Budget', model: Budget, branchField: null, ...MASTER_CODE_CONFIG.Budget },
  { key: 'TdsConfiguration', model: TdsConfiguration, branchField: null, ...MASTER_CODE_CONFIG.TdsConfiguration },
  { key: 'BranchGroup', model: BranchGroup, branchField: null, ...MASTER_CODE_CONFIG.BranchGroup },
  { key: 'Branch', model: Branch, branchField: null, ...MASTER_CODE_CONFIG.Branch },
];

function buildMissingCodeQuery(codeField) {
  return {
    $or: [
      { [codeField]: { $exists: false } },
      { [codeField]: null },
      { [codeField]: '' },
    ],
  };
}

/**
 * Audits every registered master collection for duplicate non-empty codes per company.
 * Must pass with 0 duplicates before adding or syncing unique indexes.
 */
export async function auditDuplicateCodes() {
  const report = {};
  let totalDuplicates = 0;

  for (const entry of MASTER_REGISTRY) {
    const { key, model, companyField, codeField } = entry;
    const duplicates = await model.aggregate([
      {
        $match: {
          [codeField]: { $exists: true, $nin: [null, ''] },
        },
      },
      {
        $project: {
          companyId: `$${companyField}`,
          normalizedCode: { $toUpper: { $trim: { input: { $toString: `$${codeField}` } } } },
        },
      },
      {
        $group: {
          _id: { companyId: '$companyId', code: '$normalizedCode' },
          count: { $sum: 1 },
          ids: { $push: '$_id' },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ]);

    totalDuplicates += duplicates.length;
    report[key] = {
      duplicateGroups: duplicates.length,
      samples: duplicates.slice(0, 5),
    };
  }

  return { totalDuplicates, details: report };
}

/**
 * Safely backfills missing master codes without overwriting any pre-existing code,
 * and synchronizes MasterSequence counter floors for already-populated codes.
 */
export async function backfillMissingMasterCodes({ dryRun = false } = {}) {
  await ensureMasterSequenceIndexes();

  const summary = {};
  let totalUpdated = 0;
  let totalMissingBefore = 0;

  for (const entry of MASTER_REGISTRY) {
    const {
      key,
      model,
      entityType,
      entityPrefix,
      unitScoped,
      padLength,
      companyField,
      codeField,
      branchField,
    } = entry;

    const totalDocs = await model.countDocuments();
    const missingQuery = buildMissingCodeQuery(codeField);
    const missingDocs = await model
      .find(missingQuery)
      .sort({ createdAt: 1, _id: 1 })
      .lean();

    totalMissingBefore += missingDocs.length;

    const assignedSamples = [];
    let updatedCount = 0;

    for (const doc of missingDocs) {
      const companyId = doc[companyField];
      if (!companyId) continue;

      const branchId = unitScoped && branchField ? doc[branchField] || null : null;

      let resolvedEntityType = entityType;
      let resolvedPrefix = entityPrefix;
      let extraFilter = {};

      if (key === 'Ledger') {
        resolvedPrefix = getLedgerPrefix(doc.accountType);
        resolvedEntityType = `Ledger:${resolvedPrefix}`;
      } else if (key === 'TdsConfiguration') {
        const yr = doc.documentDate
          ? new Date(doc.documentDate).getFullYear()
          : new Date().getFullYear();
        resolvedPrefix = `TDS-${yr}`;
        resolvedEntityType = `TdsConfiguration:${yr}`;
      }

      if (dryRun) {
        assignedSamples.push({ id: String(doc._id), companyId: String(companyId), status: 'would_backfill' });
        continue;
      }

      const allocated = await allocateNextCode({
        companyId,
        branchId,
        entityType: resolvedEntityType,
        entityPrefix: resolvedPrefix,
        padLength,
        model,
        companyField,
        codeField,
        extraFilter,
      });

      const writeRes = await model.updateOne(
        {
          _id: doc._id,
          ...missingQuery,
        },
        {
          $set: { [codeField]: allocated.code },
        }
      );

      if (writeRes.modifiedCount === 1) {
        updatedCount++;
        totalUpdated++;
        if (assignedSamples.length < 10) {
          assignedSamples.push({
            id: String(doc._id),
            name: doc.name || doc.vendorName || doc.ruleName || doc.serviceName || '',
            assignedCode: allocated.code,
          });
        }
      }
    }

    // Sync sequence floors for all populated records so counters stay above existing max codes
    let syncedFloors = 0;
    if (!dryRun) {
      const populatedDocs = await model
        .find({ [codeField]: { $exists: true, $nin: [null, ''] } })
        .select(`${companyField} ${codeField} ${branchField || ''} accountType documentDate`)
        .lean();

      for (const doc of populatedDocs) {
        const companyId = doc[companyField];
        if (!companyId) continue;
        const branchId = unitScoped && branchField ? doc[branchField] || null : null;

        let resolvedEntityType = entityType;
        let resolvedPrefix = entityPrefix;
        if (key === 'Ledger') {
          resolvedPrefix = getLedgerPrefix(doc.accountType);
          resolvedEntityType = `Ledger:${resolvedPrefix}`;
        } else if (key === 'TdsConfiguration') {
          const yr = doc.documentDate
            ? new Date(doc.documentDate).getFullYear()
            : new Date().getFullYear();
          resolvedPrefix = `TDS-${yr}`;
          resolvedEntityType = `TdsConfiguration:${yr}`;
        }

        await syncSequenceFloor({
          companyId,
          branchId,
          entityType: resolvedEntityType,
          entityPrefix: resolvedPrefix,
          codeValue: doc[codeField],
        });
        syncedFloors++;
      }
    }

    const missingAfter = await model.countDocuments(buildMissingCodeQuery(codeField));

    summary[key] = {
      totalDocs,
      missingBefore: missingDocs.length,
      updatedCount,
      missingAfter,
      syncedFloors,
      samples: assignedSamples,
    };
  }

  return { dryRun, totalMissingBefore, totalUpdated, masters: summary };
}

/**
 * Ensures unique indexes across all master collections once zero duplicate codes exist.
 */
export async function syncMasterIndexes() {
  const dupAudit = await auditDuplicateCodes();
  if (dupAudit.totalDuplicates > 0) {
    const err = new Error(
      `Cannot sync unique indexes: found ${dupAudit.totalDuplicates} duplicate code group(s). Resolve duplicates first.`
    );
    err.code = 'DUPLICATE_CODES_EXIST';
    err.details = dupAudit;
    throw err;
  }

  await ensureMasterSequenceIndexes();

  const indexResults = {};
  for (const entry of MASTER_REGISTRY) {
    await entry.model.syncIndexes();
    const indexes = await entry.model.collection.indexes().catch(() => []);
    indexResults[entry.key] = indexes.map((idx) => ({
      name: idx.name,
      key: idx.key,
      unique: Boolean(idx.unique),
    }));
  }

  const seqIndexes = await mongoose.connection
    .collection('mastersequences')
    .indexes()
    .catch(() => []);
  indexResults.MasterSequence = seqIndexes.map((idx) => ({
    name: idx.name,
    key: idx.key,
    unique: Boolean(idx.unique),
  }));

  return { dupAudit, indexResults };
}

/**
 * Full end-to-end safe audit -> backfill -> floor sync -> index verification pipeline.
 */
export async function runCodeBackfillAndVerify({ dryRun = false } = {}) {
  const duplicateAuditBefore = await auditDuplicateCodes();
  if (duplicateAuditBefore.totalDuplicates > 0) {
    const err = new Error('Pre-backfill audit detected duplicate codes. Aborting safely.');
    err.details = duplicateAuditBefore;
    throw err;
  }

  const backfill = await backfillMissingMasterCodes({ dryRun });
  const indexes = dryRun ? null : await syncMasterIndexes();

  return {
    duplicateAuditBefore,
    backfill,
    indexes,
  };
}

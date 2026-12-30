import mongoose from 'mongoose';
import MasterSequence from '../models/MasterSequence.js';
import Branch from '../models/Branch.js';

let verifiedConnectionSignature = null;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Central configuration registry for master code generation.
 * unitScoped: true means codes follow UNITPREFIX-ENTITYPREFIX-SEQUENCE when a branch/unit is attached,
 * falling back to ENTITYPREFIX-SEQUENCE when organization-level/unassigned.
 */
export const MASTER_CODE_CONFIG = {
  Employee: {
    entityType: 'Employee',
    entityPrefix: 'EMP',
    unitScoped: true,
    padLength: 3,
    companyField: 'companyId',
    codeField: 'employeeCode',
  },
  EmployeeAccounting: {
    entityType: 'EmployeeAccounting',
    entityPrefix: 'ACC-EMP',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'accountingCode',
  },
  CustomerAccounting: {
    entityType: 'CustomerAccounting',
    entityPrefix: 'ACC-BUY',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'accountingCode',
  },
  SupplierAccounting: {
    entityType: 'SupplierAccounting',
    entityPrefix: 'ACC-SUP',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'accountingCode',
  },
  ServiceProviderAccounting: {
    entityType: 'ServiceProviderAccounting',
    entityPrefix: 'ACC-SPO',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'accountCode',
  },
  SundryDebtorAccounting: {
    entityType: 'SundryDebtorAccounting',
    entityPrefix: 'ACC-SDR',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'accountCode',
  },
  SundryCreditorAccounting: {
    entityType: 'SundryCreditorAccounting',
    entityPrefix: 'ACC-SCR',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'accountCode',
  },
  BroilerShg: {
    entityType: 'BroilerShg',
    entityPrefix: 'SHG',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'shgCode',
  },
  BroilerMember: {
    entityType: 'BroilerMember',
    entityPrefix: 'MBR',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'memberCode',
  },
  BroilerMemberShed: {
    entityType: 'BroilerMemberShed',
    entityPrefix: 'MSHD',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'shedCode',
  },
  BroilerAgreement: {
    entityType: 'BroilerAgreement',
    entityPrefix: 'AGR',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'agreementNumber',
  },
  BroilerMemberTransfer: {
    entityType: 'BroilerMemberTransfer',
    entityPrefix: 'BMT',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'documentNumber',
  },
  BroilerShedMaintenance: {
    entityType: 'BroilerShedMaintenance',
    entityPrefix: 'BSM',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'documentNumber',
  },
  EmployeeFinancialProfile: {
    entityType: 'EmployeeFinancialProfile',
    entityPrefix: 'EMP-FIN',
    unitScoped: false,
    padLength: 4,
    companyField: 'companyId',
    codeField: 'profileCode',
  },
  Party: {
    entityType: 'Party',
    entityPrefix: 'PTY',
    unitScoped: true,
    padLength: 3,
    companyField: 'companyId',
    codeField: 'vendorCode',
  },
  Warehouse: {
    entityType: 'Warehouse',
    entityPrefix: 'GDN',
    unitScoped: false,
    padLength: 4,
    companyField: 'company',
    codeField: 'code',
  },
  CostCentre: {
    entityType: 'CostCentre',
    entityPrefix: 'CC',
    unitScoped: true,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  OperationalBatch: {
    entityType: 'OperationalBatch',
    entityPrefix: 'BAT',
    unitScoped: true,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  ServiceChargeOther: {
    entityType: 'ServiceChargeOther',
    entityPrefix: 'SCO',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'serviceCode',
  },
  StockItem: {
    entityType: 'StockItem',
    entityPrefix: 'ITM',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  UnitOfMeasurement: {
    entityType: 'UnitOfMeasurement',
    entityPrefix: 'UOM',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  ItemCategory: {
    entityType: 'ItemCategory',
    entityPrefix: 'ICAT',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  AccountingGroup: {
    entityType: 'AccountingGroup',
    entityPrefix: 'GRP',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  Ledger: {
    entityType: 'Ledger',
    entityPrefix: 'ACC',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  CostCategory: {
    entityType: 'CostCategory',
    entityPrefix: 'CCAT',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  Budget: {
    entityType: 'Budget',
    entityPrefix: 'BDG',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  TdsConfiguration: {
    entityType: 'TdsConfiguration',
    entityPrefix: 'TDS',
    unitScoped: false,
    padLength: 4,
    companyField: 'company',
    codeField: 'documentNumber',
  },
  BreederBreed: {
    entityType: 'BreederBreed',
    entityPrefix: 'BRD',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'breedCode',
  },
  BreederBreedStandardCurve: {
    entityType: 'BreederBreedStandardCurve',
    entityPrefix: 'CUR',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'curveCode',
  },
  BreederShed: {
    entityType: 'BreederShed',
    entityPrefix: 'SHD',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'shedCode',
  },
  BreederFlock: {
    entityType: 'BreederFlock',
    entityPrefix: 'FLK',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'flockCode',
  },
  HatcheryMachine: {
    entityType: 'HatcheryMachine',
    entityPrefix: 'MAC',
    unitScoped: true,
    padLength: 3,
    companyField: 'company',
    codeField: 'machineCode',
  },
  HatcheryIncubationSetting: {
    entityType: 'HatcheryIncubationSetting',
    entityPrefix: 'SET',
    unitScoped: true,
    padLength: 3,
    companyField: 'company',
    codeField: 'settingCode',
  },
  HatcheryTestInventoryMaster: {
    entityType: 'HatcheryTestInventoryMaster',
    entityPrefix: 'HTI',
    unitScoped: true,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  HatcheryEggInward: {
    entityType: 'HatcheryEggInward',
    entityPrefix: 'EGI',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'inwardNumber',
  },
  HatcheryEggGrading: {
    entityType: 'HatcheryEggGrading',
    entityPrefix: 'EGR',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'gradingNumber',
  },
  HatcheryFumigation: {
    entityType: 'HatcheryFumigation',
    entityPrefix: 'FUM',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'fumigationNumber',
  },
  HatcheryIncubationBatch: {
    entityType: 'HatcheryIncubationBatch',
    entityPrefix: 'HIB',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'batchNumber',
  },
  HatcherySetterLoading: {
    entityType: 'HatcherySetterLoading',
    entityPrefix: 'STL',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'loadingNumber',
  },
  HatcheryCandlingAudit: {
    entityType: 'HatcheryCandlingAudit',
    entityPrefix: 'CND',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'auditNumber',
  },
  HatcheryHatcherTransfer: {
    entityType: 'HatcheryHatcherTransfer',
    entityPrefix: 'HTR',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'transferNumber',
  },
  HatcheryPullout: {
    entityType: 'HatcheryPullout',
    entityPrefix: 'HPO',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'pulloutNumber',
  },
  HatcheryVaccinationPacking: {
    entityType: 'HatcheryVaccinationPacking',
    entityPrefix: 'HVP',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'recordNumber',
  },
  HatcheryDocDispatch: {
    entityType: 'HatcheryDocDispatch',
    entityPrefix: 'HDD',
    unitScoped: true,
    padLength: 4,
    companyField: 'company',
    codeField: 'dispatchNumber',
  },
  ManualBillAllocation: {
    entityType: 'ManualBillAllocation',
    entityPrefix: 'MBA',
    unitScoped: false,
    padLength: 4,
    companyField: 'company',
    codeField: 'documentNumber',
  },
  BranchGroup: {
    entityType: 'BranchGroup',
    entityPrefix: 'BGRP',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
  Branch: {
    entityType: 'Branch',
    entityPrefix: 'BR',
    unitScoped: false,
    padLength: 3,
    companyField: 'company',
    codeField: 'code',
  },
};

const BRANCH_NOISE_WORDS = new Set([
  'BRANCH',
  'UNIT',
  'PLANT',
  'DIVISION',
  'DIV',
  'OUTLET',
  'SHOP',
  'STORE',
  'CENTER',
  'CENTRE',
  'OFFICE',
  'REGIONAL',
  'ZONE',
  'DEPOT',
  'GODOWN',
]);

/**
 * Derives a short, deterministic uppercase prefix (2-3 alphanumeric chars) from a branch/unit name.
 * Strips organizational noise words when meaningful location/unit words are present.
 */
export function deriveBranchPrefix(name) {
  const tokens = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return 'BR';

  const meaningful = tokens.filter((t) => !BRANCH_NOISE_WORDS.has(t));
  const source = meaningful.join('').length >= 2 ? meaningful : tokens;

  const first = source[0] || '';
  if (first.length >= 3) {
    return first.slice(0, 3);
  }

  const combined = source.join('');
  if (combined.length >= 2) {
    return combined.slice(0, 3);
  }

  return (combined || 'BR').padEnd(2, 'X');
}

/**
 * Ensures the MasterSequence collection has the unit-aware compound unique index
 * and drops the legacy { companyId, entityType } index if present.
 */
export async function ensureMasterSequenceIndexes(force = false) {
  if (mongoose.connection.readyState !== 1) return;
  const sig = `${mongoose.connection.host}:${mongoose.connection.name}`;
  if (!force && verifiedConnectionSignature === sig) return;

  try {
    const collection = mongoose.connection.collection('mastersequences');
    const indexes = await collection.indexes().catch(() => []);
    const legacyIndexes = indexes.filter(
      (idx) =>
        idx.name === 'companyId_1_entityType_1' ||
        (idx.key && idx.key.companyId === 1 && idx.key.entityType === 1 && !('scopeKey' in idx.key))
    );

    for (const legacyIndex of legacyIndexes) {
      await collection.dropIndex(legacyIndex.name).catch(() => {});
      console.log(`[Index Migration] Dropped legacy MasterSequence index '${legacyIndex.name}'.`);
    }

    await MasterSequence.syncIndexes();

    // Migrate CostCentre name index from (company, category, name) to (company, category, branch, name) if present
    try {
      const ccCol = mongoose.connection.collection('costcentres');
      const ccIndexes = await ccCol.indexes().catch(() => []);
      const legacyCcIdx = ccIndexes.find(
        (idx) =>
          idx.name === 'company_1_category_1_name_1' ||
          (idx.key && idx.key.company === 1 && idx.key.category === 1 && idx.key.name === 1 && !('branch' in idx.key))
      );
      if (legacyCcIdx) {
        await ccCol.dropIndex(legacyCcIdx.name);
        console.log(`[Index Migration] Dropped legacy CostCentre index '${legacyCcIdx.name}'.`);
      }
    } catch {}

    verifiedConnectionSignature = sig;
  } catch (err) {
    console.warn('[Index Migration] MasterSequence index check note:', err.message);
  }
}

/**
 * Resolves a sanitized short unit prefix from an existing Branch (unit/plant/outlet/division).
 * Reuses the existing Branch organizational master without creating duplicate unit masters.
 */
export async function resolveUnitPrefix(companyId, branchId) {
  if (!branchId || branchId === 'null' || branchId === 'undefined' || branchId === 'all') {
    return { branch: null, unitPrefix: null, scopeKey: 'GLOBAL' };
  }

  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    const err = new Error('Invalid unit / branch ID format.');
    err.statusCode = 400;
    err.code = 'INVALID_BRANCH_ID';
    throw err;
  }

  const branch = await Branch.findOne({ _id: branchId, company: companyId })
    .select('_id name code division zone')
    .lean();

  if (!branch) {
    const err = new Error('Selected unit / branch does not exist or does not belong to this company.');
    err.statusCode = 400;
    err.code = 'INVALID_BRANCH_FOR_COMPANY';
    throw err;
  }

  const rawCode = (branch.code || '').trim().toUpperCase();
  const autoMatch = rawCode.match(/^([A-Z0-9]{2,6})-(\d{3,})$/);
  let unitPrefix = '';
  if (autoMatch) {
    const basePrefix = autoMatch[1];
    const seqNum = parseInt(autoMatch[2], 10);
    // First branch with this prefix uses BASE (e.g. JAM-001 -> JAM-EMP-001);
    // colliding branches use BASE{SEQ} (e.g. JAM-002 -> JAM002-EMP-001) to stay collision-free.
    unitPrefix = seqNum === 1 ? basePrefix : `${basePrefix}${autoMatch[2]}`;
  } else {
    unitPrefix = rawCode.replace(/[^A-Z0-9]/g, '');
  }

  if (!unitPrefix) {
    unitPrefix = deriveBranchPrefix(branch.name);
  }

  if (!unitPrefix) {
    unitPrefix = 'UNT';
  }

  return {
    branch,
    unitPrefix,
    scopeKey: branch._id.toString().toUpperCase(),
  };
}

/**
 * Builds the full prefix string:
 * - Unit-scoped: UNITPREFIX-ENTITYPREFIX (e.g. JAM-EMP, ANP-PTY, ITS-WH)
 * - Org-level:   ENTITYPREFIX            (e.g. GRP, ITM, UOM, ACC)
 */
export function buildFullPrefix(unitPrefix, entityPrefix) {
  const cleanEntity = String(entityPrefix || 'MST')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (unitPrefix) {
    return `${unitPrefix}-${cleanEntity}`;
  }
  return cleanEntity;
}

/**
 * Scans existing records in the target collection to find the highest numeric sequence
 * matching `${fullPrefix}-(\\d+)`. Never uses document counts.
 */
export async function getHighestExistingSequence({
  model,
  companyId,
  companyField = 'company',
  codeField = 'code',
  fullPrefix,
  extraFilter = {},
}) {
  if (!model) return 0;

  const regex = new RegExp(`^${escapeRegex(fullPrefix)}-(\\d+)$`, 'i');
  const docs = await model
    .find(
      {
        [companyField]: companyId,
        [codeField]: { $regex: regex },
        ...extraFilter,
      },
      { [codeField]: 1 }
    )
    .lean();

  let maxNum = 0;
  for (const doc of docs) {
    const val = doc?.[codeField];
    const match = typeof val === 'string' ? val.match(regex) : null;
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }
  return maxNum;
}

/**
 * Formats a code string with zero-padded sequence (minimum 3 digits by default, e.g. 001).
 */
export function formatGeneratedCode(fullPrefix, seqNum, padLength = 3) {
  return `${fullPrefix}-${String(seqNum).padStart(padLength, '0')}`;
}

/**
 * Non-mutating preview of the next available code for UI creation forms.
 * Computes max(MasterSequence.currentSequence, highestExistingInModel) + 1.
 */
export async function previewNextCode({
  companyId,
  branchId = null,
  entityType,
  entityPrefix,
  padLength = 3,
  model = null,
  companyField = 'company',
  codeField = 'code',
  extraFilter = {},
}) {
  await ensureMasterSequenceIndexes();

  const { unitPrefix, scopeKey, branch } = await resolveUnitPrefix(companyId, branchId);
  const fullPrefix = buildFullPrefix(unitPrefix, entityPrefix);

  const [seqDoc, maxExisting] = await Promise.all([
    MasterSequence.findOne({
      companyId,
      scopeKey,
      entityType,
      prefix: fullPrefix,
    }).lean(),
    getHighestExistingSequence({
      model,
      companyId,
      companyField,
      codeField,
      fullPrefix,
      extraFilter,
    }),
  ]);

  const currentMax = Math.max(seqDoc?.currentSequence || 0, maxExisting);
  const nextSeq = currentMax + 1;

  return {
    code: formatGeneratedCode(fullPrefix, nextSeq, padLength),
    fullPrefix,
    unitPrefix,
    entityPrefix: String(entityPrefix).toUpperCase(),
    sequence: nextSeq,
    scopeKey,
    branchId: branch?._id || null,
  };
}

/**
 * Atomically allocates and persists the next sequential code using MongoDB MasterSequence.
 * - Thread/concurrency safe via atomic $inc on MasterSequence
 * - Never reuses previously reserved or deleted codes
 * - Automatically advances past any pre-existing records in the collection
 */
export async function allocateNextCode({
  companyId,
  branchId = null,
  entityType,
  entityPrefix,
  padLength = 3,
  model = null,
  companyField = 'company',
  codeField = 'code',
  extraFilter = {},
}) {
  await ensureMasterSequenceIndexes();

  const { unitPrefix, scopeKey, branch } = await resolveUnitPrefix(companyId, branchId);
  const fullPrefix = buildFullPrefix(unitPrefix, entityPrefix);

  const maxExisting = await getHighestExistingSequence({
    model,
    companyId,
    companyField,
    codeField,
    fullPrefix,
    extraFilter,
  });

  const filter = {
    companyId,
    scopeKey,
    entityType,
    prefix: fullPrefix,
  };

  let attempts = 0;
  while (attempts < 5) {
    attempts++;
    try {
      // Seed the counter document at maxExisting only if it does not yet exist
      try {
        await MasterSequence.updateOne(
          filter,
          {
            $setOnInsert: {
              branchId: branch?._id || null,
              currentSequence: maxExisting,
            },
          },
          { upsert: true }
        );
      } catch (upsertErr) {
        if (upsertErr.code !== 11000) throw upsertErr;
        if (upsertErr.keyPattern && !('scopeKey' in upsertErr.keyPattern)) {
          await ensureMasterSequenceIndexes(true);
        }
      }

      // Atomically increment the counter
      const updated = await MasterSequence.findOneAndUpdate(
        filter,
        {
          $set: { branchId: branch?._id || null },
          $inc: { currentSequence: 1 },
        },
        { new: true }
      );

      if (!updated) {
        if (attempts < 5) {
          await ensureMasterSequenceIndexes(true);
          continue;
        }
        throw new Error(`Counter document missing for ${entityType} (${fullPrefix}).`);
      }

      let finalSeq = updated.currentSequence;

      // Ensure counter never returns a sequence <= maxExisting (e.g. if legacy docs were inserted manually)
      if (finalSeq <= maxExisting) {
        const targetMin = maxExisting + 1;
        const bumped = await MasterSequence.findOneAndUpdate(
          { ...filter, currentSequence: { $lt: targetMin } },
          { $set: { currentSequence: targetMin } },
          { new: true }
        );
        if (bumped) {
          finalSeq = bumped.currentSequence;
        } else {
          // Another concurrent request already bumped it; increment once more cleanly
          const nextInc = await MasterSequence.findOneAndUpdate(
            filter,
            { $inc: { currentSequence: 1 } },
            { new: true }
          );
          finalSeq = nextInc.currentSequence;
        }
      }

      return {
        code: formatGeneratedCode(fullPrefix, finalSeq, padLength),
        fullPrefix,
        unitPrefix,
        entityPrefix: String(entityPrefix).toUpperCase(),
        sequence: finalSeq,
        scopeKey,
        branchId: branch?._id || null,
      };
    } catch (err) {
      if (err.code === 11000 && attempts < 5) {
        continue;
      }
      throw err;
    }
  }

  throw new Error(`Failed to allocate atomic sequence for ${entityType} (${fullPrefix}).`);
}

/**
 * Synchronizes MasterSequence floor if an explicit code matching `${fullPrefix}-<num>`
 * was inserted directly (e.g., via bulk import or legacy API caller).
 */
export async function syncSequenceFloor({
  companyId,
  branchId = null,
  entityType,
  entityPrefix,
  codeValue,
}) {
  if (!codeValue || typeof codeValue !== 'string') return;
  await ensureMasterSequenceIndexes();

  const { unitPrefix, scopeKey, branch } = await resolveUnitPrefix(companyId, branchId);
  const fullPrefix = buildFullPrefix(unitPrefix, entityPrefix);
  const regex = new RegExp(`^${escapeRegex(fullPrefix)}-(\\d+)$`, 'i');
  const match = codeValue.trim().match(regex);
  if (!match) return;

  const num = parseInt(match[1], 10);
  if (isNaN(num) || num <= 0) return;

  const filter = { companyId, scopeKey, entityType, prefix: fullPrefix };
  try {
    await MasterSequence.updateOne(
      filter,
      {
        $setOnInsert: { branchId: branch?._id || null },
        $max: { currentSequence: num },
      },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) {
      console.warn('[CodeGenerator] Sequence floor sync warning:', err.message);
    }
  }
}

/**
 * Enforces immutability of an already-saved master code during update/edit operations.
 */
export function assertCodeImmutable(existingCode, incomingCode, entityLabel = 'Record') {
  if (!existingCode) return; // Allows backfilling if record previously had no code
  if (incomingCode === undefined || incomingCode === null) return;

  const normalizedIncoming = String(incomingCode).trim().toUpperCase();
  const normalizedExisting = String(existingCode).trim().toUpperCase();

  if (normalizedIncoming && normalizedIncoming !== normalizedExisting) {
    const err = new Error(
      `${entityLabel} code is auto-generated and permanently locked. It cannot be modified after creation. (Current: "${normalizedExisting}", Attempted: "${normalizedIncoming}")`
    );
    err.statusCode = 400;
    err.code = 'CODE_IMMUTABLE';
    throw err;
  }
}

/**
 * Retries saving a Mongoose document when a concurrent E11000 collision occurs on its code field.
 */
export async function saveWithCodeRetry(createFn, allocateFn, maxAttempts = 4) {
  let attempts = 0;
  while (attempts < maxAttempts) {
    attempts++;
    const allocated = await allocateFn();
    try {
      return await createFn(allocated.code);
    } catch (err) {
      const isCodeDup =
        err.code === 11000 &&
        err.keyPattern &&
        (err.keyPattern.code ||
          err.keyPattern.employeeCode ||
          err.keyPattern.accountingCode ||
          err.keyPattern.accountCode ||
          err.keyPattern.profileCode ||
          err.keyPattern.vendorCode ||
          err.keyPattern.serviceCode ||
          err.keyPattern.pulloutNumber ||
          err.keyPattern.documentNumber);
      if (isCodeDup && attempts < maxAttempts) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Unable to allocate a unique code due to concurrent updates. Please try again.');
}

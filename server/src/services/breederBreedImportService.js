import mongoose from 'mongoose';
import BreederBreed from '../models/BreederBreed.js';
import AuditLog from '../models/AuditLog.js';
import { MASTER_CODE_CONFIG, allocateNextCode } from './codeGeneratorService.js';

export const MAX_BREED_IMPORT_ROWS = 500;

export const SUPPORTED_SPECIES_CATEGORIES = [
  'Parent Stock - Broiler',
  'Parent Stock - Layer',
  'Grandparent Stock',
  'Commercial Layer',
  'Other',
];

const SPECIES_LOOKUP = new Map(
  SUPPORTED_SPECIES_CATEGORIES.map((category) => [category.toLowerCase(), category])
);

function createImportError(message, code = 'BREED_IMPORT_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pickField(row, keys) {
  if (!row || typeof row !== 'object') return undefined;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] !== undefined && row[key] !== null) {
      const val = typeof row[key] === 'string' ? row[key].trim() : row[key];
      if (val !== '') return val;
    }
  }
  // Fallback: case-insensitive / normalized header match
  const normalizedKeys = new Map();
  for (const k of Object.keys(row)) {
    const clean = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    normalizedKeys.set(clean, row[k]);
  }
  for (const key of keys) {
    const cleanTarget = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizedKeys.has(cleanTarget)) {
      const rawVal = normalizedKeys.get(cleanTarget);
      const val = typeof rawVal === 'string' ? rawVal.trim() : rawVal;
      if (val !== undefined && val !== null && val !== '') return val;
    }
  }
  return undefined;
}

function parseFiniteNumber(rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === '') return null;
  if (typeof rawValue === 'boolean') return NaN;
  const num = Number(String(rawValue).replace(/,/g, '').trim());
  return Number.isFinite(num) ? num : NaN;
}

function normalizeRowInput(rawRow, idx) {
  const explicitRowNum = Number(rawRow?._rowNumber ?? rawRow?.rowNumber);
  const rowNumber = Number.isInteger(explicitRowNum) && explicitRowNum >= 2 ? explicitRowNum : idx + 2;

  const breedNameRaw = pickField(rawRow, ['Breed Name', 'breedName', 'breed_name', 'Name']);
  const breedCodeRaw = pickField(rawRow, ['Breed Code', 'breedCode', 'breed_code', 'Code']);
  const speciesRaw = pickField(rawRow, ['Species Category', 'speciesCategory', 'species_category', 'Species']);
  const ratioRaw = pickField(rawRow, [
    'Females per Male (1:N)',
    'Females per Male',
    'Male:Female Ratio',
    'maleFemaleRatio',
    'male_female_ratio',
    'Ratio',
  ]);
  const layStartRaw = pickField(rawRow, ['Lay Start Week', 'layStartWeek', 'lay_start_week']);
  const peakLayRaw = pickField(rawRow, ['Peak Lay Week', 'peakLayWeek', 'peak_lay_week']);
  const depletionRaw = pickField(rawRow, ['Depletion Week', 'depletionWeek', 'depletion_week']);
  const statusRaw = pickField(rawRow, ['Status', 'status']);
  const descriptionRaw = pickField(rawRow, ['Description', 'description', 'Remarks', 'remarks']);

  return {
    rowNumber,
    breedName: breedNameRaw !== undefined ? String(breedNameRaw).trim() : '',
    manualBreedCode: breedCodeRaw !== undefined ? String(breedCodeRaw).trim().toUpperCase() : '',
    speciesRaw: speciesRaw !== undefined ? String(speciesRaw).trim() : '',
    ratioRaw,
    layStartRaw,
    peakLayRaw,
    depletionRaw,
    statusRaw: statusRaw !== undefined ? String(statusRaw).trim() : '',
    description: descriptionRaw !== undefined ? String(descriptionRaw).trim() : '',
  };
}

async function runWithTransactionIfSupported(fn) {
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const res = await fn(session);
    await session.commitTransaction();
    return res;
  } catch (err) {
    if (session && session.inTransaction()) {
      await session.abortTransaction().catch(() => {});
    }
    const msg = String(err?.message || '');
    if (
      msg.includes('Transaction numbers are only allowed on a replica set') ||
      msg.includes('does not support transactions')
    ) {
      return await fn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

/**
 * Validates uploaded breed import rows against schema rules, week constraints,
 * species enums, in-file duplicates, existing database records, and auto-code policy.
 */
export async function previewBulkImportBreeds(
  companyId,
  rawRows = [],
  { hasBreedCodeColumn = false } = {}
) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw createImportError('No data rows found in the uploaded file.', 'EMPTY_IMPORT_FILE', 400);
  }
  if (rawRows.length > MAX_BREED_IMPORT_ROWS) {
    throw createImportError(
      `Import file contains ${rawRows.length} rows, which exceeds the maximum limit of ${MAX_BREED_IMPORT_ROWS} rows per batch.`,
      'IMPORT_LIMIT_EXCEEDED',
      400
    );
  }

  const existingBreeds = await BreederBreed.find({ company: companyId })
    .select('_id breedCode breedName')
    .lean();

  const existingByName = new Map();
  const existingByCode = new Map();
  for (const b of existingBreeds) {
    if (b.breedName) {
      existingByName.set(String(b.breedName).trim().toLowerCase(), b);
    }
    if (b.breedCode) {
      existingByCode.set(String(b.breedCode).trim().toUpperCase(), b);
    }
  }

  const seenNamesInFile = new Map();
  const seenCodesInFile = new Map();

  const rows = [];
  let validRecords = 0;
  let invalidRecords = 0;
  let duplicateRecords = 0;

  for (let i = 0; i < rawRows.length; i += 1) {
    const parsed = normalizeRowInput(rawRows[i], i);
    const errors = [];
    let isDuplicate = false;

    // 1. Disallow manually uploaded Breed Codes & detect duplicate codes
    if (parsed.manualBreedCode) {
      errors.push(
        `Breed Code "${parsed.manualBreedCode}" cannot be assigned manually; Breed Codes are generated automatically.`
      );
      if (existingByCode.has(parsed.manualBreedCode)) {
        isDuplicate = true;
        errors.push(`Duplicate Breed Code "${parsed.manualBreedCode}" already exists in Breed Master.`);
      } else if (seenCodesInFile.has(parsed.manualBreedCode)) {
        isDuplicate = true;
        errors.push(
          `Duplicate Breed Code "${parsed.manualBreedCode}" repeats Row ${seenCodesInFile.get(parsed.manualBreedCode)}.`
        );
      } else {
        seenCodesInFile.set(parsed.manualBreedCode, parsed.rowNumber);
      }
    }

    // 2. Breed Name mandatory & duplicate checks
    if (!parsed.breedName) {
      errors.push('Breed Name is required.');
    } else {
      if (parsed.breedName.length > 120) {
        errors.push('Breed Name cannot exceed 120 characters.');
      }
      const lowerName = parsed.breedName.toLowerCase();
      if (existingByName.has(lowerName)) {
        const match = existingByName.get(lowerName);
        isDuplicate = true;
        errors.push(
          `Duplicate Breed Name "${parsed.breedName}" already exists in Breed Master (${match.breedCode}).`
        );
      } else if (seenNamesInFile.has(lowerName)) {
        isDuplicate = true;
        errors.push(
          `Duplicate Breed Name "${parsed.breedName}" repeats Row ${seenNamesInFile.get(lowerName)} in this file.`
        );
      } else {
        seenNamesInFile.set(lowerName, parsed.rowNumber);
      }
    }

    // 3. Species Category validation
    let normalizedSpecies = '';
    if (!parsed.speciesRaw) {
      errors.push('Species Category is required.');
    } else {
      const mapped = SPECIES_LOOKUP.get(parsed.speciesRaw.toLowerCase());
      if (!mapped) {
        errors.push(
          `Unsupported Species Category "${parsed.speciesRaw}". Allowed: ${SUPPORTED_SPECIES_CATEGORIES.join(', ')}.`
        );
      } else {
        normalizedSpecies = mapped;
      }
    }

    // 4. Females per Male (1:N) validation
    const ratioNum = parseFiniteNumber(parsed.ratioRaw);
    if (ratioNum === null) {
      errors.push('Females per Male (1:N) is required.');
    } else if (!Number.isFinite(ratioNum) || ratioNum < 0.01 || ratioNum > 100) {
      errors.push('Females per Male (1:N) must be a numeric value between 0.01 and 100.');
    }

    // 5. Week numeric validations
    const layStartNum = parseFiniteNumber(parsed.layStartRaw);
    if (layStartNum === null) {
      errors.push('Lay Start Week is required.');
    } else if (!Number.isInteger(layStartNum) || layStartNum < 1 || layStartNum > 60) {
      errors.push('Lay Start Week must be a whole number between 1 and 60.');
    }

    const peakLayNum = parseFiniteNumber(parsed.peakLayRaw);
    if (peakLayNum === null) {
      errors.push('Peak Lay Week is required.');
    } else if (!Number.isInteger(peakLayNum) || peakLayNum < 1 || peakLayNum > 80) {
      errors.push('Peak Lay Week must be a whole number between 1 and 80.');
    }

    const depletionNum = parseFiniteNumber(parsed.depletionRaw);
    if (depletionNum === null) {
      errors.push('Depletion Week is required.');
    } else if (!Number.isInteger(depletionNum) || depletionNum < 10 || depletionNum > 120) {
      errors.push('Depletion Week must be a whole number between 10 and 120.');
    }

    // Strict chronological lifecycle check
    if (
      Number.isInteger(layStartNum) &&
      Number.isInteger(peakLayNum) &&
      layStartNum >= peakLayNum
    ) {
      errors.push(`Lay Start Week (${layStartNum}) must be less than Peak Lay Week (${peakLayNum}).`);
    }
    if (
      Number.isInteger(peakLayNum) &&
      Number.isInteger(depletionNum) &&
      peakLayNum >= depletionNum
    ) {
      errors.push(`Peak Lay Week (${peakLayNum}) must be less than Depletion Week (${depletionNum}).`);
    }

    // 6. Status validation (mandatory if provided, defaults to active only when empty if desired — validate cleanly)
    let normalizedStatus = 'active';
    if (!parsed.statusRaw) {
      errors.push('Status is required (active or inactive).');
    } else {
      const lowerStatus = parsed.statusRaw.toLowerCase();
      if (lowerStatus !== 'active' && lowerStatus !== 'inactive') {
        errors.push(`Invalid Status "${parsed.statusRaw}". Must be "active" or "inactive".`);
      } else {
        normalizedStatus = lowerStatus;
      }
    }

    if (parsed.description.length > 500) {
      errors.push('Description cannot exceed 500 characters.');
    }

    let rowStatus = 'valid';
    if (errors.length > 0) {
      if (isDuplicate) {
        duplicateRecords += 1;
        rowStatus = 'duplicate';
      }
      invalidRecords += 1;
      if (!isDuplicate) {
        rowStatus = 'invalid';
      }
    } else {
      validRecords += 1;
    }

    rows.push({
      rowNumber: parsed.rowNumber,
      status: rowStatus,
      isDuplicate,
      errors,
      raw: {
        breedName: parsed.breedName,
        speciesCategory: parsed.speciesRaw,
        maleFemaleRatio: parsed.ratioRaw ?? '',
        layStartWeek: parsed.layStartRaw ?? '',
        peakLayWeek: parsed.peakLayRaw ?? '',
        depletionWeek: parsed.depletionRaw ?? '',
        status: parsed.statusRaw,
        description: parsed.description,
        ...(parsed.manualBreedCode ? { breedCode: parsed.manualBreedCode } : {}),
      },
      normalized:
        errors.length === 0
          ? {
              breedName: parsed.breedName,
              speciesCategory: normalizedSpecies,
              maleFemaleRatio: Number(ratioNum),
              layStartWeek: Number(layStartNum),
              peakLayWeek: Number(peakLayNum),
              depletionWeek: Number(depletionNum),
              status: normalizedStatus,
              remarks: parsed.description,
            }
          : null,
    });
  }

  return {
    maxRows: MAX_BREED_IMPORT_ROWS,
    supportedSpeciesCategories: SUPPORTED_SPECIES_CATEGORIES,
    hasBreedCodeColumn: Boolean(hasBreedCodeColumn),
    summary: {
      totalRecords: rawRows.length,
      validRecords,
      invalidRecords,
      duplicateRecords,
    },
    rows,
  };
}

/**
 * Re-validates rows on the server, allocates unique backend Breed Codes, and performs
 * safe atomic bulk insertion without creating duplicate or partial records.
 */
export async function executeBulkImportBreeds(
  companyId,
  rawRows = [],
  userId = null,
  { hasBreedCodeColumn = false, rejectIfAnyInvalid = false } = {}
) {
  const preview = await previewBulkImportBreeds(companyId, rawRows, { hasBreedCodeColumn });
  const validEntries = preview.rows.filter((r) => r.status === 'valid' && r.normalized);

  if (rejectIfAnyInvalid && preview.summary.invalidRecords > 0) {
    throw createImportError(
      `Import aborted: ${preview.summary.invalidRecords} invalid/duplicate row(s) found. Resolve errors and re-upload.`,
      'VALIDATION_ERROR',
      400,
      { summary: preview.summary }
    );
  }

  if (validEntries.length === 0) {
    throw createImportError(
      'No valid breed records found to import. Please review row validation errors.',
      'NO_VALID_RECORDS',
      400,
      { summary: preview.summary }
    );
  }

  const createdDocs = await runWithTransactionIfSupported(async (session) => {
    // Re-check inside execution boundary against concurrent inserts
    const namesRegex = validEntries.map((r) => new RegExp(`^${escapeRegex(r.normalized.breedName)}$`, 'i'));
    const conflictQuery = BreederBreed.find({
      company: companyId,
      breedName: { $in: namesRegex },
    }).select('breedCode breedName');
    if (session) conflictQuery.session(session);
    const conflicting = await conflictQuery.lean();

    if (conflicting.length > 0) {
      throw createImportError(
        `Duplicate Breed Name "${conflicting[0].breedName}" (${conflicting[0].breedCode}) already exists in Breed Master.`,
        'DUPLICATE_RECORD',
        409
      );
    }

    const docsToInsert = [];
    for (const entry of validEntries) {
      const alloc = await allocateNextCode({
        companyId,
        branchId: null,
        ...MASTER_CODE_CONFIG.BreederBreed,
        model: BreederBreed,
      });
      docsToInsert.push({
        company: companyId,
        breedCode: alloc.code,
        breedName: entry.normalized.breedName,
        speciesCategory: entry.normalized.speciesCategory,
        maleFemaleRatio: entry.normalized.maleFemaleRatio,
        layStartWeek: entry.normalized.layStartWeek,
        peakLayWeek: entry.normalized.peakLayWeek,
        depletionWeek: entry.normalized.depletionWeek,
        weeklyStandards: [],
        remarks: entry.normalized.remarks,
        status: entry.normalized.status,
        createdBy: userId || null,
        updatedBy: userId || null,
      });
    }

    if (session) {
      return await BreederBreed.insertMany(docsToInsert, { ordered: true, session });
    }

    // Standalone MongoDB compensating rollback if insertMany fails partway
    const inserted = [];
    try {
      for (const docPayload of docsToInsert) {
        const created = await BreederBreed.create(docPayload);
        inserted.push(created);
      }
      return inserted;
    } catch (insertErr) {
      if (inserted.length > 0) {
        await BreederBreed.deleteMany({
          company: companyId,
          _id: { $in: inserted.map((d) => d._id) },
        }).catch(() => {});
      }
      throw insertErr;
    }
  });

  // Non-blocking audit trail entries
  try {
    const auditDocs = createdDocs.map((doc) => ({
      action: 'BREEDER_BREED_CREATED',
      targetType: 'BreederBreed',
      targetId: doc._id,
      targetName: doc.breedName,
      company: companyId,
      performedBy: userId || null,
      newValues: typeof doc.toObject === 'function' ? doc.toObject() : doc,
    }));
    await AuditLog.insertMany(auditDocs, { ordered: false });
  } catch {
    // Non-blocking audit logging
  }

  const serialized = createdDocs.map((d) => {
    const obj = typeof d.toObject === 'function' ? d.toObject() : d;
    return {
      ...obj,
      breed_master_id: obj._id ? obj._id.toString() : undefined,
    };
  });

  return {
    importedCount: serialized.length,
    skippedInvalidCount: preview.summary.invalidRecords - preview.summary.duplicateRecords,
    skippedDuplicateCount: preview.summary.duplicateRecords,
    summary: preview.summary,
    createdBreeds: serialized,
  };
}

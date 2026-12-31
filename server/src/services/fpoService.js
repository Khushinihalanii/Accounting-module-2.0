import mongoose from 'mongoose';
import Fpo from '../models/Fpo.js';
import FpoCounter from '../models/FpoCounter.js';
import AuditLog from '../models/AuditLog.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import {
  PAN_REGEX,
  TAN_REGEX,
  GSTIN_REGEX,
  MOBILE_REGEX,
} from '../utils/branchProfileUtils.js';

const CIN_REGEX = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
import { validateStrictEmailFormat } from './companyValidationService.js';
import {
  validateFpoLogoMetadata,
  removeStoredFpoLogo,
} from './fpoLogoStorageService.js';
import { escapeRegex } from '../utils/regex.js';

// The two Acts the client uses. aliases are the names saved before the list was reduced.
export const DEFAULT_FPO_REGISTRATION_TYPES = [
  {
    code: 'PRODUCER_COMPANY_ACT',
    label: 'Producer Company Act',
    idType: 'CIN',
    active: true,
    aliases: ['Producer Company (Companies Act, 2013)', 'Producer Company (Companies Act, 1956)'],
  },
  {
    code: 'COOPERATIVE_SOCIETY_ACT',
    label: 'Cooperative Society Act',
    idType: 'REG_NO',
    active: true,
    aliases: ['Cooperative Societies Act'],
  },
];

const FPO_CODE_REGEX = /^FPO-(\d+)$/i;
const GENERIC_FPO_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const STATUTORY_REG_CODE_REGEX = /^[A-Z0-9][A-Z0-9/\\.\-\s]{3,39}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const GENERIC_PIN_REGEX = /^[A-Za-z0-9\-\s]{3,12}$/;
const GENERAL_REG_NO_REGEX = /^[A-Z0-9][A-Z0-9/\\.\-\s]{2,59}$/;

export class FpoServiceError extends Error {
  constructor(message, code = 'FPO_VALIDATION_ERROR', statusCode = 400, details = null) {
    super(message);
    this.name = 'FpoServiceError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export async function getRegistrationTypesConfig() {
  const settings = await getOrCreateGlobalSettings();
  const configured = Array.isArray(settings?.fpoConfig?.registrationTypes)
    ? settings.fpoConfig.registrationTypes.filter((item) => item && item.active !== false && item.label)
    : [];

  return {
    registrationTypes:
      configured.length > 0
        ? configured.map((item) => ({
            code: String(item.code || '').trim().toUpperCase(),
            label: String(item.label || '').trim(),
            idType: item.idType === 'CIN' ? 'CIN' : 'REG_NO',
            active: item.active !== false,
          }))
        : DEFAULT_FPO_REGISTRATION_TYPES,
  };
}

function resolveRegistrationTypeSpec(rawRegisteredUnder, registrationTypes) {
  const lower = String(rawRegisteredUnder || '').trim().toLowerCase();
  if (!lower) return null;
  return (
    registrationTypes.find((item) =>
      [item.label, item.code, ...(item.aliases || [])].some((name) => name.toLowerCase() === lower)
    ) || null
  );
}

/** An Act that is no longer in the list stays valid on the FPO that already has it. */
function keepStoredRegistrationType(label) {
  const requiresCin =
    /companies act|producer company|section 8/i.test(label) && !/cooperative|society|trust/i.test(label);
  return { label, idType: requiresCin ? 'CIN' : 'REG_NO' };
}

export function formatFpoCodeFromSequence(seq) {
  return `FPO-${String(seq).padStart(3, '0')}`;
}

async function getHighestNumericFpoSuffix(session = null) {
  const docs = await Fpo.find({ fpoCode: /^FPO-\d+$/i })
    .select('fpoCode')
    .session(session || null)
    .lean();

  let maxSeq = 0;
  for (const doc of docs) {
    const match = FPO_CODE_REGEX.exec(String(doc.fpoCode || '').trim());
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }
  return maxSeq;
}

/**
 * Computes next preview FPO code dynamically from DB + FpoCounter without mutating sequence.
 * Never hardcodes FPO-019; preserves room for existing/migrated FPO codes cleanly.
 */
export async function previewNextFpoCode() {
  const [counter, maxExisting] = await Promise.all([
    FpoCounter.findOne({ key: 'FPO_MASTER' }).lean(),
    getHighestNumericFpoSuffix(),
  ]);
  const counterSeq = Number(counter?.currentSequence || 0);
  let candidateSeq = Math.max(counterSeq, maxExisting) + 1;

  while (await Fpo.exists({ fpoCode: formatFpoCodeFromSequence(candidateSeq) })) {
    candidateSeq += 1;
  }

  return formatFpoCodeFromSequence(candidateSeq);
}

/**
 * Atomically allocates a unique FPO code using FpoCounter synchronized against existing Fpo rows.
 */
async function allocateNextFpoCode() {
  const maxExisting = await getHighestNumericFpoSuffix();

  await FpoCounter.findOneAndUpdate(
    { key: 'FPO_MASTER' },
    {
      $setOnInsert: { key: 'FPO_MASTER', prefix: 'FPO' },
      $max: { currentSequence: maxExisting },
    },
    { upsert: true, new: true }
  );

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const updated = await FpoCounter.findOneAndUpdate(
      { key: 'FPO_MASTER' },
      { $inc: { currentSequence: 1 } },
      { new: true }
    );
    const code = formatFpoCodeFromSequence(updated.currentSequence);
    const exists = await Fpo.exists({ fpoCode: code });
    if (!exists) {
      return code;
    }
  }

  throw new FpoServiceError('Unable to allocate unique FPO Code. Please retry.', 'CODE_GENERATION_FAILED', 500);
}

async function advanceCounterIfHigher(fpoCode) {
  const match = FPO_CODE_REGEX.exec(String(fpoCode || '').trim());
  if (!match) return;
  const seq = Number.parseInt(match[1], 10);
  if (!Number.isFinite(seq) || seq <= 0) return;

  await FpoCounter.findOneAndUpdate(
    { key: 'FPO_MASTER' },
    {
      $setOnInsert: { key: 'FPO_MASTER', prefix: 'FPO' },
      $max: { currentSequence: seq },
    },
    { upsert: true, new: true }
  );
}

export function maskPan(pan = '') {
  const clean = String(pan || '').trim().toUpperCase();
  if (clean.length !== 10) return clean ? '••••••••••' : '—';
  return `${clean.slice(0, 2)}••••${clean.slice(6)}`;
}

export function formatFpoListDto(doc) {
  return {
    id: doc._id,
    _id: doc._id,
    fpoCode: doc.fpoCode,
    fpoName: doc.fpoName,
    registeredUnder: doc.registeredUnder,
    dateOfIncorporation: doc.dateOfIncorporation,
    cinOrRegNo: doc.cinOrRegNo,
    faceValuePerShare: doc.faceValuePerShare,
    panMasked: maskPan(doc.pan),
    tan: doc.tan,
    gstin: doc.gstin || '',
    pfRegistrationCode: doc.pfRegistrationCode || '',
    esicRegistrationCode: doc.esicRegistrationCode || '',
    professionalTaxNo: doc.professionalTaxNo || '',
    registeredAddress: doc.registeredAddress,
    officeAddress: doc.officeAddress,
    communicationAddress: doc.communicationAddress,
    country: doc.country || '',
    state: doc.state || '',
    district: doc.district || '',
    pinCode: doc.pinCode || '',
    mobile: doc.mobile,
    officialEmail: doc.officialEmail,
    logo: doc.logo || null,
    status: doc.status,
    company: doc.company || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function formatFpoDetailDto(doc) {
  return {
    id: doc._id,
    _id: doc._id,
    fpoCode: doc.fpoCode,
    fpoName: doc.fpoName,
    registeredUnder: doc.registeredUnder,
    dateOfIncorporation: doc.dateOfIncorporation,
    cinOrRegNo: doc.cinOrRegNo,
    faceValuePerShare: doc.faceValuePerShare,
    pan: doc.pan,
    panMasked: maskPan(doc.pan),
    tan: doc.tan,
    gstin: doc.gstin || '',
    pfRegistrationCode: doc.pfRegistrationCode || '',
    esicRegistrationCode: doc.esicRegistrationCode || '',
    professionalTaxNo: doc.professionalTaxNo || '',
    registeredAddress: doc.registeredAddress,
    officeAddress: doc.officeAddress,
    communicationAddress: doc.communicationAddress,
    country: doc.country || '',
    state: doc.state || '',
    district: doc.district || '',
    pinCode: doc.pinCode || '',
    mobile: doc.mobile,
    officialEmail: doc.officialEmail,
    personalEmail: doc.personalEmail || '',
    logo: doc.logo || null,
    status: doc.status,
    company: doc.company || null,
    isMigrated: Boolean(doc.isMigrated),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function normalizeMobileInput(rawMobile) {
  const digitsOnly = String(rawMobile || '').trim().replace(/[\s\-()]/g, '');
  return digitsOnly.replace(/^(?:\+?91|0)/, '');
}

async function validateAndNormalizeFpoPayload(rawInput, { isEdit = false, existingDoc = null } = {}) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const fieldErrors = {};
  const { registrationTypes } = await getRegistrationTypesConfig();

  // Section A – Basic FPO Information
  const fpoName = String(input.fpoName ?? existingDoc?.fpoName ?? '').trim().replace(/\s+/g, ' ');
  if (!fpoName) {
    fieldErrors.fpoName = 'FPO Name is required.';
  } else if (!/[a-zA-Z]/.test(fpoName) || fpoName.length < 3 || fpoName.length > 200) {
    fieldErrors.fpoName = 'FPO Name must be 3 to 200 characters and include alphabetic characters.';
  }

  const rawRegisteredUnder = String(input.registeredUnder ?? existingDoc?.registeredUnder ?? '').trim();
  let regTypeSpec = resolveRegistrationTypeSpec(rawRegisteredUnder, registrationTypes);
  if (!regTypeSpec && isEdit && rawRegisteredUnder && rawRegisteredUnder === existingDoc?.registeredUnder) {
    regTypeSpec = keepStoredRegistrationType(rawRegisteredUnder);
  }
  if (!rawRegisteredUnder) {
    fieldErrors.registeredUnder = 'Registered Under type is required.';
  } else if (!regTypeSpec) {
    fieldErrors.registeredUnder = `Registered Under must be one of: ${registrationTypes.map((t) => t.label).join(', ')}.`;
  }

  const rawDate = input.dateOfIncorporation ?? existingDoc?.dateOfIncorporation;
  let parsedDate = null;
  if (!rawDate) {
    fieldErrors.dateOfIncorporation = 'Date of Incorporation / Registration is required.';
  } else {
    const dt = new Date(rawDate);
    const minDate = new Date('1850-01-01T00:00:00.000Z');
    const maxDate = new Date();
    maxDate.setUTCHours(23, 59, 59, 999);
    if (Number.isNaN(dt.getTime())) {
      fieldErrors.dateOfIncorporation = 'Enter a valid Date of Incorporation / Registration.';
    } else if (dt < minDate || dt > maxDate) {
      fieldErrors.dateOfIncorporation = 'Date of Incorporation cannot be before 1850 or in the future.';
    } else {
      parsedDate = dt;
    }
  }

  const cinOrRegNo = String(input.cinOrRegNo ?? existingDoc?.cinOrRegNo ?? '').trim().toUpperCase();
  if (!cinOrRegNo) {
    fieldErrors.cinOrRegNo = 'CIN / Registration No. is required.';
  } else if (regTypeSpec?.idType === 'CIN') {
    if (!CIN_REGEX.test(cinOrRegNo)) {
      fieldErrors.cinOrRegNo =
        'Must be a valid 21-character MCA CIN (e.g. U01110MP2020PTC051234) for Companies Act / Producer Company registration.';
    }
  } else if (!GENERAL_REG_NO_REGEX.test(cinOrRegNo) || !/[A-Z0-9]{2}/.test(cinOrRegNo)) {
    fieldErrors.cinOrRegNo = 'Enter a valid Registration Number (3 to 60 alphanumeric characters, /, - or . allowed).';
  }

  const rawFaceValue =
    input.faceValuePerShare !== undefined
      ? input.faceValuePerShare
      : existingDoc?.faceValuePerShare;
  let faceValuePerShare = null;
  if (rawFaceValue === '' || rawFaceValue === null || rawFaceValue === undefined) {
    fieldErrors.faceValuePerShare = 'Face Value per Share (Rs.) is required.';
  } else {
    const num = Number(rawFaceValue);
    if (!Number.isFinite(num)) {
      fieldErrors.faceValuePerShare = 'Face Value per Share must be a valid number.';
    } else if (num < 0) {
      fieldErrors.faceValuePerShare = 'Face Value per Share cannot be negative.';
    } else {
      faceValuePerShare = Math.round(num * 100) / 100;
    }
  }

  // FPO Code handling
  let fpoCode = existingDoc?.fpoCode || '';
  if (!isEdit && input.fpoCode !== undefined && String(input.fpoCode).trim() !== '') {
    const providedCode = String(input.fpoCode).trim().toUpperCase();
    if (!GENERIC_FPO_CODE_REGEX.test(providedCode)) {
      fieldErrors.fpoCode = 'FPO Code must be 2 to 30 alphanumeric characters (hyphens/underscores allowed).';
    } else {
      fpoCode = providedCode;
    }
  }

  // Section B – Statutory Information
  const pan = String(input.pan ?? existingDoc?.pan ?? '').trim().toUpperCase();
  if (!pan) {
    fieldErrors.pan = 'PAN No. is required.';
  } else if (!PAN_REGEX.test(pan)) {
    fieldErrors.pan = 'PAN No. must match the 10-character format AAAAA9999A (e.g. AAACM1234A).';
  }

  const tan = String(input.tan ?? existingDoc?.tan ?? '').trim().toUpperCase();
  if (!tan) {
    fieldErrors.tan = 'TAN No. is required.';
  } else if (!TAN_REGEX.test(tan)) {
    fieldErrors.tan = 'TAN No. must match the 10-character format AAAA99999A (e.g. BPLM12345A).';
  }

  const gstin = String(input.gstin !== undefined ? input.gstin : (existingDoc?.gstin || '')).trim().toUpperCase();
  if (gstin) {
    if (!GSTIN_REGEX.test(gstin)) {
      fieldErrors.gstin = 'GST No. must be a valid 15-character GSTIN.';
    } else if (PAN_REGEX.test(pan) && gstin.slice(2, 12) !== pan) {
      fieldErrors.gstin = 'GST No. characters 3 to 12 must match the FPO PAN No.';
    }
  }

  const pfRegistrationCode = String(
    input.pfRegistrationCode !== undefined ? input.pfRegistrationCode : (existingDoc?.pfRegistrationCode || '')
  )
    .trim()
    .toUpperCase();
  if (pfRegistrationCode && !STATUTORY_REG_CODE_REGEX.test(pfRegistrationCode)) {
    fieldErrors.pfRegistrationCode = 'PF Registration Code must be 4 to 40 valid alphanumeric/slash/hyphen characters.';
  }

  const esicRegistrationCode = String(
    input.esicRegistrationCode !== undefined ? input.esicRegistrationCode : (existingDoc?.esicRegistrationCode || '')
  )
    .trim()
    .toUpperCase();
  if (esicRegistrationCode && !STATUTORY_REG_CODE_REGEX.test(esicRegistrationCode)) {
    fieldErrors.esicRegistrationCode = 'ESIC Registration Code must be 4 to 40 valid alphanumeric/slash/hyphen characters.';
  }

  const professionalTaxNo = String(
    input.professionalTaxNo !== undefined ? input.professionalTaxNo : (existingDoc?.professionalTaxNo || '')
  )
    .trim()
    .toUpperCase();
  if (professionalTaxNo && !STATUTORY_REG_CODE_REGEX.test(professionalTaxNo)) {
    fieldErrors.professionalTaxNo = 'Professional Tax No. must be 4 to 40 valid alphanumeric/slash/hyphen characters.';
  }

  // Section C – Address & Communication Details (3 separate independent mandatory fields)
  const registeredAddress = String(
    input.registeredAddress ?? existingDoc?.registeredAddress ?? ''
  ).trim();
  if (!registeredAddress) {
    fieldErrors.registeredAddress = 'Registered Address is required.';
  } else if (registeredAddress.length < 5 || registeredAddress.length > 500) {
    fieldErrors.registeredAddress = 'Registered Address must be between 5 and 500 characters.';
  }

  const officeAddress = String(input.officeAddress ?? existingDoc?.officeAddress ?? '').trim();
  if (!officeAddress) {
    fieldErrors.officeAddress = 'Office Address is required.';
  } else if (officeAddress.length < 5 || officeAddress.length > 500) {
    fieldErrors.officeAddress = 'Office Address must be between 5 and 500 characters.';
  }

  const communicationAddress = String(
    input.communicationAddress ?? existingDoc?.communicationAddress ?? ''
  ).trim();
  if (!communicationAddress) {
    fieldErrors.communicationAddress = 'Communication Address is required.';
  } else if (communicationAddress.length < 5 || communicationAddress.length > 500) {
    fieldErrors.communicationAddress = 'Communication Address must be between 5 and 500 characters.';
  }

  const location = {};
  for (const [key, label] of [['country', 'Country'], ['state', 'State Name'], ['district', 'District']]) {
    location[key] = String(input[key] ?? existingDoc?.[key] ?? '').trim().replace(/\s+/g, ' ');
    if (!location[key]) fieldErrors[key] = `${label} is required.`;
    else if (location[key].length > 100) fieldErrors[key] = `${label} cannot exceed 100 characters.`;
  }

  const pinCode = String(input.pinCode ?? existingDoc?.pinCode ?? '').trim();
  const isIndia = location.country.toLowerCase() === 'india';
  if (!pinCode) {
    fieldErrors.pinCode = 'Pin Code is required.';
  } else if (isIndia ? !INDIAN_PIN_REGEX.test(pinCode) : !GENERIC_PIN_REGEX.test(pinCode)) {
    fieldErrors.pinCode = isIndia
      ? 'Pin Code must be a valid 6-digit Indian PIN code (e.g. 466001).'
      : 'Pin Code must be 3 to 12 alphanumeric characters.';
  }

  const mobile = normalizeMobileInput(input.mobile ?? existingDoc?.mobile ?? '');
  if (!mobile) {
    fieldErrors.mobile = 'Mobile No. is required.';
  } else if (!MOBILE_REGEX.test(mobile)) {
    fieldErrors.mobile = 'Mobile No. must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
  }

  const officialEmailRaw = String(input.officialEmail ?? existingDoc?.officialEmail ?? '').trim();
  const officialEmailCheck = validateStrictEmailFormat(officialEmailRaw);
  if (!officialEmailCheck.valid) {
    fieldErrors.officialEmail = officialEmailRaw
      ? officialEmailCheck.message.replace(/^Email Address/i, 'Official Email')
      : 'Official Email is required.';
  }

  const personalEmailRaw = String(
    input.personalEmail !== undefined ? input.personalEmail : (existingDoc?.personalEmail || '')
  ).trim();
  let normalizedPersonalEmail = '';
  if (personalEmailRaw) {
    const personalEmailCheck = validateStrictEmailFormat(personalEmailRaw);
    if (!personalEmailCheck.valid) {
      fieldErrors.personalEmail = personalEmailCheck.message.replace(/^Email Address/i, 'Personal Email');
    } else {
      normalizedPersonalEmail = personalEmailCheck.normalized;
    }
  }

  // Section D – Branding & Status
  let logo = existingDoc?.logo || null;
  if (input.logo !== undefined) {
    try {
      logo = validateFpoLogoMetadata(input.logo);
    } catch (err) {
      fieldErrors.logo = err.message;
    }
  }

  const status = String(input.status ?? existingDoc?.status ?? 'active').trim().toLowerCase();
  if (!['active', 'inactive'].includes(status)) {
    fieldErrors.status = 'Status must be either Active or Inactive.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstMsg = Object.values(fieldErrors)[0];
    throw new FpoServiceError(firstMsg, 'VALIDATION_ERROR', 400, fieldErrors);
  }

  return {
    fpoCode: fpoCode || undefined,
    fpoName,
    registeredUnder: regTypeSpec.label,
    dateOfIncorporation: parsedDate,
    cinOrRegNo,
    faceValuePerShare,
    pan,
    tan,
    gstin: gstin || undefined,
    pfRegistrationCode,
    esicRegistrationCode,
    professionalTaxNo,
    registeredAddress,
    officeAddress,
    communicationAddress,
    country: location.country,
    state: location.state,
    district: location.district,
    pinCode,
    mobile,
    officialEmail: officialEmailCheck.normalized,
    personalEmail: normalizedPersonalEmail,
    logo,
    status,
  };
}

async function assertNoDuplicateFpo(payload, excludeId = null) {
  const baseExclude = excludeId ? { _id: { $ne: excludeId } } : {};

  if (payload.fpoCode) {
    const dupCode = await Fpo.findOne({ ...baseExclude, fpoCode: payload.fpoCode }).select('_id fpoCode').lean();
    if (dupCode) {
      throw new FpoServiceError(
        `An FPO with FPO Code "${payload.fpoCode}" already exists.`,
        'DUPLICATE_FPO_CODE',
        409,
        { fpoCode: `An FPO with FPO Code "${payload.fpoCode}" already exists.` }
      );
    }
  }

  const dupCin = await Fpo.findOne({ ...baseExclude, cinOrRegNo: payload.cinOrRegNo }).select('_id cinOrRegNo').lean();
  if (dupCin) {
    throw new FpoServiceError(
      `An FPO with CIN / Registration No. "${payload.cinOrRegNo}" already exists.`,
      'DUPLICATE_CIN_REG_NO',
      409,
      { cinOrRegNo: `An FPO with CIN / Registration No. "${payload.cinOrRegNo}" already exists.` }
    );
  }

  const dupPan = await Fpo.findOne({ ...baseExclude, pan: payload.pan }).select('_id pan').lean();
  if (dupPan) {
    throw new FpoServiceError(
      `An FPO with PAN No. "${payload.pan}" already exists.`,
      'DUPLICATE_PAN',
      409,
      { pan: `An FPO with PAN No. "${payload.pan}" already exists.` }
    );
  }

  if (payload.gstin) {
    const dupGstin = await Fpo.findOne({ ...baseExclude, gstin: payload.gstin }).select('_id gstin').lean();
    if (dupGstin) {
      throw new FpoServiceError(
        `An FPO with GST No. "${payload.gstin}" already exists.`,
        'DUPLICATE_GSTIN',
        409,
        { gstin: `An FPO with GST No. "${payload.gstin}" already exists.` }
      );
    }
  }
}

function mapMongoDuplicateKeyError(err) {
  if (err?.code !== 11000) return err;
  const key = Object.keys(err.keyPattern || err.keyValue || {})[0] || '';
  if (key === 'fpoCode') {
    return new FpoServiceError('An FPO with this FPO Code already exists.', 'DUPLICATE_FPO_CODE', 409, {
      fpoCode: 'An FPO with this FPO Code already exists.',
    });
  }
  if (key === 'cinOrRegNo') {
    return new FpoServiceError('An FPO with this CIN / Registration No. already exists.', 'DUPLICATE_CIN_REG_NO', 409, {
      cinOrRegNo: 'An FPO with this CIN / Registration No. already exists.',
    });
  }
  if (key === 'pan') {
    return new FpoServiceError('An FPO with this PAN No. already exists.', 'DUPLICATE_PAN', 409, {
      pan: 'An FPO with this PAN No. already exists.',
    });
  }
  if (key === 'gstin') {
    return new FpoServiceError('An FPO with this GST No. already exists.', 'DUPLICATE_GSTIN', 409, {
      gstin: 'An FPO with this GST No. already exists.',
    });
  }
  return new FpoServiceError('Duplicate FPO record detected.', 'DUPLICATE_FPO_RECORD', 409);
}

function buildTenantReadFilter({ isSuperAdmin, assignedCompanyIds = [] }) {
  if (isSuperAdmin) return {};
  if (assignedCompanyIds.length === 0) {
    return { company: null };
  }
  return {
    $or: [{ company: null }, { company: { $in: assignedCompanyIds } }],
  };
}

/** FPOs one company can use: its own, plus central FPOs that belong to no company. */
function buildCompanyFpoFilter(companyId, { isSuperAdmin, assignedCompanyIds = [] }) {
  const cleanId = String(companyId).trim();
  if (!/^[a-f\d]{24}$/i.test(cleanId)) {
    throw new FpoServiceError('Invalid company identifier.', 'INVALID_COMPANY_ID', 400);
  }
  if (!isSuperAdmin && !assignedCompanyIds.includes(cleanId)) {
    throw new FpoServiceError('Cross-company access denied for FPO records.', 'FORBIDDEN', 403);
  }
  return { $or: [{ company: null }, { company: cleanId }] };
}

function assertFpoTenantAccess(fpoDoc, { isSuperAdmin, assignedCompanyIds = [] }) {
  if (isSuperAdmin || !fpoDoc?.company) return;
  const fpoCompanyId = fpoDoc.company.toString();
  if (!assignedCompanyIds.includes(fpoCompanyId)) {
    throw new FpoServiceError('Cross-company access denied for this FPO record.', 'FORBIDDEN', 403);
  }
}

export async function listFpos({
  search = '',
  status = '',
  page = 1,
  limit = 20,
  companyId = '',
  isSuperAdmin = false,
  assignedCompanyIds = [],
} = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const andFilters = [];
  const tenantFilter = companyId
    ? buildCompanyFpoFilter(companyId, { isSuperAdmin, assignedCompanyIds })
    : buildTenantReadFilter({ isSuperAdmin, assignedCompanyIds });
  if (Object.keys(tenantFilter).length > 0) {
    andFilters.push(tenantFilter);
  }

  const normalizedStatus = String(status || '').trim().toLowerCase();
  if (['active', 'inactive'].includes(normalizedStatus)) {
    andFilters.push({ status: normalizedStatus });
  }

  const cleanedSearch = String(search || '').trim();
  if (cleanedSearch) {
    const rx = new RegExp(escapeRegex(cleanedSearch), 'i');
    andFilters.push({
      $or: [{ fpoCode: rx }, { fpoName: rx }, { cinOrRegNo: rx }, { officialEmail: rx }],
    });
  }

  const query = andFilters.length > 0 ? { $and: andFilters } : {};
  const countTenantQuery = Object.keys(tenantFilter).length > 0 ? tenantFilter : {};

  const [rows, total, totalCount, activeCount, inactiveCount] = await Promise.all([
    Fpo.find(query)
      .sort({ fpoCode: 1, createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    Fpo.countDocuments(query),
    Fpo.countDocuments(countTenantQuery),
    Fpo.countDocuments({ ...countTenantQuery, status: 'active' }),
    Fpo.countDocuments({ ...countTenantQuery, status: 'inactive' }),
  ]);

  return {
    fpos: rows.map(formatFpoListDto),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
    summary: {
      totalCount,
      activeCount,
      inactiveCount,
    },
  };
}

export async function getFpoById(fpoId, { isSuperAdmin = false, assignedCompanyIds = [] } = {}) {
  if (!mongoose.Types.ObjectId.isValid(fpoId)) {
    throw new FpoServiceError('Invalid FPO identifier.', 'INVALID_ID', 400);
  }
  const fpo = await Fpo.findById(fpoId).lean();
  if (!fpo) {
    throw new FpoServiceError('FPO record not found.', 'NOT_FOUND', 404);
  }
  assertFpoTenantAccess(fpo, { isSuperAdmin, assignedCompanyIds });
  return formatFpoDetailDto(fpo);
}

export async function createFpo(
  rawInput,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [], requestedCompanyId = null } = {}
) {
  const validated = await validateAndNormalizeFpoPayload(rawInput, { isEdit: false });

  // Determine company ownership when provided or scoped
  let companyId = null;
  const candidateCompanyId = rawInput?.companyId || requestedCompanyId || null;
  if (candidateCompanyId) {
    if (!mongoose.Types.ObjectId.isValid(candidateCompanyId)) {
      throw new FpoServiceError('Invalid company identifier.', 'INVALID_COMPANY_ID', 400);
    }
    if (!isSuperAdmin && !assignedCompanyIds.includes(candidateCompanyId.toString())) {
      throw new FpoServiceError('Cross-company FPO creation denied.', 'FORBIDDEN', 403);
    }
    companyId = new mongoose.Types.ObjectId(candidateCompanyId);
  } else if (!isSuperAdmin && assignedCompanyIds.length > 0) {
    companyId = new mongoose.Types.ObjectId(assignedCompanyIds[0]);
  }

  // Always check duplicates before allocating sequence
  await assertNoDuplicateFpo(validated);

  const finalCode = validated.fpoCode || (await allocateNextFpoCode());

  let created = null;
  try {
    created = await Fpo.create({
      ...validated,
      fpoCode: finalCode,
      company: companyId,
      isMigrated: Boolean(rawInput?.isMigrated),
      createdBy: actorUserId || null,
      updatedBy: actorUserId || null,
    });
  } catch (err) {
    throw mapMongoDuplicateKeyError(err);
  }

  await advanceCounterIfHigher(created.fpoCode);

  await AuditLog.create({
    action: 'FPO_CREATED',
    userId: actorUserId || null,
    companyId: companyId || null,
    details: {
      fpoId: created._id,
      fpoCode: created.fpoCode,
      fpoName: created.fpoName,
      registeredUnder: created.registeredUnder,
      status: created.status,
    },
    ipAddress,
  });

  return formatFpoDetailDto(created.toObject());
}

export async function updateFpo(
  fpoId,
  rawInput,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(fpoId)) {
    throw new FpoServiceError('Invalid FPO identifier.', 'INVALID_ID', 400);
  }

  const existing = await Fpo.findById(fpoId);
  if (!existing) {
    throw new FpoServiceError('FPO record not found.', 'NOT_FOUND', 404);
  }
  assertFpoTenantAccess(existing, { isSuperAdmin, assignedCompanyIds });

  // fpoCode must remain strictly immutable after creation
  const sanitizedInput = { ...(rawInput || {}) };
  if (
    sanitizedInput.fpoCode !== undefined &&
    String(sanitizedInput.fpoCode).trim() !== '' &&
    String(sanitizedInput.fpoCode).trim().toUpperCase() !== existing.fpoCode
  ) {
    throw new FpoServiceError('FPO Code is permanent and cannot be changed once created.', 'IMMUTABLE_FPO_CODE', 400, {
      fpoCode: 'FPO Code cannot be modified.',
    });
  }
  delete sanitizedInput.fpoCode;

  const validated = await validateAndNormalizeFpoPayload(sanitizedInput, {
    isEdit: true,
    existingDoc: existing.toObject(),
  });

  await assertNoDuplicateFpo(validated, existing._id);

  const previousLogoKey = existing.logo?.storageKey || '';
  const nextLogoKey = validated.logo?.storageKey || '';

  existing.fpoName = validated.fpoName;
  existing.registeredUnder = validated.registeredUnder;
  existing.dateOfIncorporation = validated.dateOfIncorporation;
  existing.cinOrRegNo = validated.cinOrRegNo;
  existing.faceValuePerShare = validated.faceValuePerShare;
  existing.pan = validated.pan;
  existing.tan = validated.tan;
  existing.gstin = validated.gstin;
  existing.pfRegistrationCode = validated.pfRegistrationCode;
  existing.esicRegistrationCode = validated.esicRegistrationCode;
  existing.professionalTaxNo = validated.professionalTaxNo;
  existing.registeredAddress = validated.registeredAddress;
  existing.officeAddress = validated.officeAddress;
  existing.communicationAddress = validated.communicationAddress;
  existing.country = validated.country;
  existing.state = validated.state;
  existing.district = validated.district;
  existing.pinCode = validated.pinCode;
  existing.mobile = validated.mobile;
  existing.officialEmail = validated.officialEmail;
  existing.personalEmail = validated.personalEmail;
  existing.logo = validated.logo;
  existing.status = validated.status;
  existing.updatedBy = actorUserId || null;

  try {
    await existing.save();
  } catch (err) {
    throw mapMongoDuplicateKeyError(err);
  }

  if (previousLogoKey && previousLogoKey !== nextLogoKey) {
    await removeStoredFpoLogo(previousLogoKey);
  }

  await AuditLog.create({
    action: 'FPO_UPDATED',
    userId: actorUserId || null,
    companyId: existing.company || null,
    details: {
      fpoId: existing._id,
      fpoCode: existing.fpoCode,
      fpoName: existing.fpoName,
      status: existing.status,
    },
    ipAddress,
  });

  return formatFpoDetailDto(existing.toObject());
}

export async function updateFpoStatus(
  fpoId,
  nextStatusRaw,
  { actorUserId, ipAddress = null, isSuperAdmin = false, assignedCompanyIds = [] } = {}
) {
  if (!mongoose.Types.ObjectId.isValid(fpoId)) {
    throw new FpoServiceError('Invalid FPO identifier.', 'INVALID_ID', 400);
  }

  const nextStatus = String(nextStatusRaw || '').trim().toLowerCase();
  if (!['active', 'inactive'].includes(nextStatus)) {
    throw new FpoServiceError('Status must be either "active" or "inactive".', 'INVALID_STATUS', 400);
  }

  const existing = await Fpo.findById(fpoId);
  if (!existing) {
    throw new FpoServiceError('FPO record not found.', 'NOT_FOUND', 404);
  }
  assertFpoTenantAccess(existing, { isSuperAdmin, assignedCompanyIds });

  const previousStatus = existing.status;
  existing.status = nextStatus;
  existing.updatedBy = actorUserId || null;
  await existing.save();

  await AuditLog.create({
    action: nextStatus === 'active' ? 'FPO_ACTIVATED' : 'FPO_DEACTIVATED',
    userId: actorUserId || null,
    companyId: existing.company || null,
    details: {
      fpoId: existing._id,
      fpoCode: existing.fpoCode,
      fpoName: existing.fpoName,
      previousStatus,
      nextStatus,
    },
    ipAddress,
  });

  return formatFpoDetailDto(existing.toObject());
}

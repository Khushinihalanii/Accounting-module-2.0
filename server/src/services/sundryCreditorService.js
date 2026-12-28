import mongoose from 'mongoose';
import SundryCreditorProfile from '../models/SundryCreditorProfile.js';
import Ledger from '../models/Ledger.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import {
  ACCOUNT_TYPES,
  BILL_ALLOCATION_METHODS,
  GST_TYPES,
  GST_REQUIRED_TYPES,
  MSME_STATUSES,
  YES_NO_OPTIONS,
  CREDITOR_PARTY_TYPES,
  CREDITOR_ACCOUNT_SUB_TYPES,
  CREDITOR_PROFILE_MAPPINGS,
} from '../config/erpDropdowns.js';
import { normalizeBillAllocationMethod } from '../config/billAllocation.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { lookupBankByIfsc } from './employeeService.js';
import { escapeRegex } from '../utils/regex.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

function errWithCode(message, code = 'VALIDATION_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function trimStr(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

function parseBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const l = v.trim().toLowerCase();
    if (l === 'true' || l === 'yes' || l === '1') return true;
    if (l === 'false' || l === 'no' || l === '0') return false;
  }
  return null;
}

function parseDateOrNull(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isIndia(country) {
  return trimStr(country || 'India').toLowerCase() === 'india';
}

function assertValidCompanyId(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(String(companyId))) {
    throw errWithCode('Invalid Company ID.', 'INVALID_ID', 400);
  }
  return new mongoose.Types.ObjectId(companyId);
}

export async function getNextSundryCreditorAccountCode(companyId) {
  const cId = assertValidCompanyId(companyId);
  const result = await previewNextCode({
    companyId: cId,
    branchId: null,
    ...MASTER_CODE_CONFIG.SundryCreditorAccounting,
    model: SundryCreditorProfile,
  });
  return result.code;
}

export async function allocateNextSundryCreditorAccountCode(companyId) {
  const cId = assertValidCompanyId(companyId);
  return allocateNextCode({
    companyId: cId,
    branchId: null,
    ...MASTER_CODE_CONFIG.SundryCreditorAccounting,
    model: SundryCreditorProfile,
  });
}

export async function lookupSundryCreditorIFSC(rawIfsc) {
  return lookupBankByIfsc(rawIfsc);
}

export async function getSundryCreditorOptions(companyId) {
  const cId = assertValidCompanyId(companyId);
  const [ledgers, tdsSections] = await Promise.all([
    Ledger.find({ company: cId, isActive: true })
      .select('_id name code alias accountType group')
      .populate('group', 'name nature')
      .sort({ name: 1 })
      .lean(),
    TdsConfiguration.find({ company: cId, status: 'active' })
      .select('_id tdsNature ruleName tdsPercentage thresholdAmount')
      .sort({ tdsNature: 1 })
      .lean(),
  ]);

  return {
    defaultAccountType: ACCOUNT_TYPES.CREDITOR,
    partyTypes: CREDITOR_PARTY_TYPES,
    accountSubTypes: CREDITOR_ACCOUNT_SUB_TYPES,
    gstTypes: GST_TYPES,
    gstRequiredTypes: Array.from(GST_REQUIRED_TYPES),
    msmeStatuses: MSME_STATUSES,
    yesNoOptions: YES_NO_OPTIONS,
    profileMappings: CREDITOR_PROFILE_MAPPINGS,
    billAllocationMethods: BILL_ALLOCATION_METHODS,
    ledgers,
    tdsSections,
  };
}

export async function getActiveSundryCreditorDropdown(companyId, search = '') {
  const cId = assertValidCompanyId(companyId);
  const filter = { companyId: cId, status: 'Active' };
  const s = trimStr(search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ accountCode: rx }, { accountName: rx }, { mobile: rx }];
  }
  return SundryCreditorProfile.find(filter)
    .select('_id accountCode accountName partyType accountSubType mobile status generalLedgerId billAllocationMethod')
    .sort({ accountName: 1 })
    .limit(100)
    .lean();
}

async function validateAndNormalize(companyId, payload, { isUpdate = false, existing = null } = {}) {
  const cId = assertValidCompanyId(companyId);
  const errors = {};
  const src = payload && typeof payload === 'object' ? payload : {};

  if (isUpdate && existing && src.accountCode !== undefined && trimStr(src.accountCode) !== '') {
    assertCodeImmutable(src.accountCode, existing.accountCode, 'Account Code');
  }

  const pick = (key, fallback = '') => (src[key] !== undefined ? src[key] : existing ? existing[key] : fallback);

  // Step 1
  const partyType = trimStr(pick('partyType'));
  const accountSubType = trimStr(pick('accountSubType'));
  const accountName = trimStr(pick('accountName'));
  const fatherName = trimStr(pick('fatherName'));
  const husbandName = trimStr(pick('husbandName'));
  const dobRaw = pick('dateOfBirth', null);
  const dateOfBirth = dobRaw ? parseDateOrNull(dobRaw) : null;
  const pan = trimStr(pick('pan')).toUpperCase();
  const aadhaarNumber = trimStr(pick('aadhaarNumber')).replace(/\s+/g, '');

  // Step 2
  const gstType = trimStr(pick('gstType'));
  let gstin = trimStr(pick('gstin')).toUpperCase();
  const msmeParsed = src.msmeRegistered !== undefined ? parseBool(src.msmeRegistered) : existing ? Boolean(existing.msmeRegistered) : null;
  let msmeStatus = trimStr(pick('msmeStatus'));
  let msmeUdyamNumber = trimStr(pick('msmeUdyamNumber')).toUpperCase();

  // Step 3
  const address = trimStr(pick('address'));
  const country = trimStr(pick('country', 'India')) || 'India';
  const state = trimStr(pick('state'));
  const district = trimStr(pick('district'));
  const pinCode = trimStr(pick('pinCode'));
  const contactPerson = trimStr(pick('contactPerson'));
  const mobile = trimStr(pick('mobile')).replace(/\s+/g, '');
  const email = trimStr(pick('email')).toLowerCase();

  // Step 4
  const bankAccountName = trimStr(pick('bankAccountName'));
  const bankAccountNumber = trimStr(pick('bankAccountNumber'));
  const bankIfscCode = trimStr(pick('bankIfscCode')).toUpperCase();
  const bankBranch = trimStr(pick('bankBranch'));

  // Step 5
  const tdsParsed = src.tdsApplicable !== undefined ? parseBool(src.tdsApplicable) : existing ? Boolean(existing.tdsApplicable) : null;
  let tdsConfigurationId = pick('tdsConfigurationId', null) || null;
  let tdsSection = trimStr(pick('tdsSection'));
  const profileMapping = trimStr(pick('profileMapping'));
  const generalLedgerIdRaw = pick('generalLedgerId', null) || null;
  const billAllocationMethod = normalizeBillAllocationMethod(pick('billAllocationMethod'));

  // Step 1 validation
  if (!partyType || !CREDITOR_PARTY_TYPES.includes(partyType)) errors.partyType = 'Select a valid Party Type.';
  if (!accountSubType || !CREDITOR_ACCOUNT_SUB_TYPES.includes(accountSubType)) errors.accountSubType = 'Select a valid Account Sub Type.';
  if (!accountName) errors.accountName = 'Account Name is required.';
  if (dobRaw && !dateOfBirth) errors.dateOfBirth = 'Enter a valid Date of Birth.';
  if (!pan) errors.pan = 'PAN Number is required.';
  else if (!PAN_REGEX.test(pan)) errors.pan = 'Invalid PAN format (expected e.g. ABCDE1234F).';
  if (aadhaarNumber && !AADHAAR_REGEX.test(aadhaarNumber)) errors.aadhaarNumber = 'Aadhaar Number must be exactly 12 digits.';

  // Step 2 validation – GST conditional
  if (!gstType || !GST_TYPES.includes(gstType)) {
    errors.gstType = 'Select a valid GST Type.';
  } else if (GST_REQUIRED_TYPES.has(gstType)) {
    if (!gstin) errors.gstin = `GST Number is required for GST Type "${gstType}".`;
    else if (!GSTIN_REGEX.test(gstin)) errors.gstin = 'Invalid 15-character GSTIN format.';
  } else {
    gstin = '';
  }

  // Step 2 validation – MSME conditional
  if (msmeParsed === null) {
    errors.msmeRegistered = 'MSME Registered (Yes/No) is required.';
  } else if (msmeParsed === true) {
    if (!msmeStatus || !MSME_STATUSES.includes(msmeStatus)) {
      errors.msmeStatus = 'MSME Status is required when MSME Registered is Yes.';
    }
    if (!msmeUdyamNumber) {
      errors.msmeUdyamNumber = 'MSME Udyam Number is required when MSME Registered is Yes.';
    } else if (!UDYAM_REGEX.test(msmeUdyamNumber)) {
      errors.msmeUdyamNumber = 'Invalid Udyam Number format (expected UDYAM-XX-00-0000000).';
    }
  } else {
    msmeStatus = '';
    msmeUdyamNumber = '';
  }

  // Step 3 validation
  if (!address) errors.address = 'Address is required.';
  if (!country) errors.country = 'Country is required.';
  if (!state) errors.state = 'State Name is required.';
  if (!district) errors.district = 'District Name is required.';
  if (!pinCode) errors.pinCode = 'PIN Code is required.';
  else if (isIndia(country) && !INDIAN_PIN_REGEX.test(pinCode)) {
    errors.pinCode = 'PIN Code must be a valid 6-digit Indian postal code.';
  }
  if (!mobile) errors.mobile = 'Mobile Number is required.';
  else if (isIndia(country) && !MOBILE_REGEX.test(mobile)) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (email && !EMAIL_REGEX.test(email)) errors.email = 'Enter a valid email address.';

  // Step 4 validation
  if (!bankAccountName) errors.bankAccountName = 'Bank Account Name is required.';
  if (!bankAccountNumber) errors.bankAccountNumber = 'Bank Account Number is required.';
  if (!bankIfscCode) errors.bankIfscCode = 'Bank IFSC Code is required.';
  else if (!IFSC_REGEX.test(bankIfscCode)) errors.bankIfscCode = 'Invalid IFSC format (expected e.g. SBIN0001234).';

  // Step 5 validation
  if (tdsParsed === null) errors.tdsApplicable = 'TDS Applicable (Yes/No) is required.';
  if (!profileMapping || !CREDITOR_PROFILE_MAPPINGS.includes(profileMapping)) {
    errors.profileMapping = 'Select a valid Profile Mapping.';
  }
  if (!billAllocationMethod || !BILL_ALLOCATION_METHODS.includes(billAllocationMethod)) {
    errors.billAllocationMethod = 'Select a valid Bill Allocation Method.';
  }

  let generalLedgerId = null;
  if (!generalLedgerIdRaw || !mongoose.Types.ObjectId.isValid(String(generalLedgerIdRaw))) {
    errors.generalLedgerId = 'General Ledger is required.';
  } else {
    const ledger = await Ledger.findOne({ _id: generalLedgerIdRaw, company: cId, isActive: true })
      .select('_id name code')
      .lean();
    if (!ledger) {
      errors.generalLedgerId = 'Selected General Ledger does not exist or is inactive for this company.';
    } else {
      generalLedgerId = ledger._id;
    }
  }

  if (tdsParsed === true) {
    if (tdsConfigurationId && mongoose.Types.ObjectId.isValid(String(tdsConfigurationId))) {
      const cfg = await TdsConfiguration.findOne({ _id: tdsConfigurationId, company: cId, status: 'active' }).lean();
      if (!cfg) {
        errors.tdsSection = 'Selected TDS section does not exist or is inactive for this company.';
      } else {
        tdsConfigurationId = cfg._id;
        tdsSection = cfg.tdsNature || cfg.ruleName || tdsSection;
      }
    } else if (tdsSection) {
      const cfg = await TdsConfiguration.findOne({
        company: cId,
        status: 'active',
        $or: [{ tdsNature: tdsSection }, { ruleName: tdsSection }],
      }).lean();
      if (!cfg) {
        errors.tdsSection = 'Selected TDS Under Section does not match an active TDS Configuration.';
      } else {
        tdsConfigurationId = cfg._id;
        tdsSection = cfg.tdsNature || cfg.ruleName || tdsSection;
      }
    } else {
      errors.tdsSection = 'TDS Under Section is required when TDS Applicable is Yes.';
    }
  } else {
    tdsConfigurationId = null;
    tdsSection = '';
  }

  if (Object.keys(errors).length > 0) {
    throw errWithCode(Object.values(errors)[0], 'VALIDATION_ERROR', 400, errors);
  }

  // Company-scoped duplicate checks
  const exclude = existing ? { _id: { $ne: existing._id } } : {};
  const dupChecks = [
    pan ? { pan, label: 'PAN Number' } : null,
    aadhaarNumber ? { aadhaarNumber, label: 'Aadhaar Number' } : null,
    gstin ? { gstin, label: 'GST Number' } : null,
    mobile ? { mobile, label: 'Mobile Number' } : null,
  ].filter(Boolean);

  for (const check of dupChecks) {
    const { label, ...query } = check;
    const hit = await SundryCreditorProfile.findOne({ companyId: cId, ...exclude, ...query }).select('_id accountCode').lean();
    if (hit) {
      throw errWithCode(
        `Duplicate ${label}: already registered with Sundry Creditor ${hit.accountCode}.`,
        'DUPLICATE_SUNDRY_CREDITOR',
        409
      );
    }
  }

  return {
    accountType: ACCOUNT_TYPES.CREDITOR,
    partyType,
    accountSubType,
    accountName,
    fatherName,
    husbandName,
    dateOfBirth,
    pan,
    aadhaarNumber,
    gstType,
    gstin,
    msmeRegistered: msmeParsed,
    msmeStatus,
    msmeUdyamNumber,
    address,
    country,
    state,
    district,
    pinCode,
    contactPerson,
    mobile,
    email,
    bankAccountName,
    bankAccountNumber,
    bankIfscCode,
    bankBranch,
    tdsApplicable: tdsParsed,
    tdsConfigurationId,
    tdsSection,
    profileMapping,
    generalLedgerId,
    billAllocationMethod,
  };
}

function handleMongoDupKey(err) {
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {}).find((k) => k !== 'companyId') || 'field';
    return errWithCode(`Duplicate Sundry Creditor ${field} already exists for this company.`, 'DUPLICATE_SUNDRY_CREDITOR', 409);
  }
  return err;
}

export async function createSundryCreditor(companyId, payload, userId = null) {
  const cId = assertValidCompanyId(companyId);
  const data = await validateAndNormalize(companyId, payload, { isUpdate: false });
  let saved;
  try {
    saved = await saveWithCodeRetry(
      async (accountCode) => {
        const doc = new SundryCreditorProfile({
          companyId: cId,
          accountCode,
          ...data,
          status: 'Active',
          createdBy: userId || null,
          updatedBy: userId || null,
        });
        return doc.save();
      },
      () => allocateNextSundryCreditorAccountCode(cId)
    );
  } catch (err) {
    throw handleMongoDupKey(err);
  }

  return getSundryCreditorById(companyId, saved._id);
}

export async function getSundryCreditorById(companyId, id) {
  const cId = assertValidCompanyId(companyId);
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw errWithCode('Invalid Sundry Creditor ID.', 'INVALID_ID', 400);
  }
  const doc = await SundryCreditorProfile.findOne({ _id: id, companyId: cId })
    .populate('generalLedgerId', 'name code alias accountType')
    .populate('tdsConfigurationId', 'tdsNature ruleName tdsPercentage thresholdAmount');
  if (!doc) {
    throw errWithCode('Sundry Creditor Profile not found.', 'NOT_FOUND', 404);
  }
  return doc.toJSON();
}

export async function listSundryCreditors(companyId, query = {}) {
  const cId = assertValidCompanyId(companyId);
  const filter = { companyId: cId };
  const s = trimStr(query.search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ accountCode: rx }, { accountName: rx }, { mobile: rx }, { pan: rx }, { gstin: rx }, { district: rx }];
  }
  if (query.status && ['Active', 'Inactive'].includes(query.status)) {
    filter.status = query.status;
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [items, total, activeCount, inactiveCount] = await Promise.all([
    SundryCreditorProfile.find(filter)
      .populate('generalLedgerId', 'name code')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    SundryCreditorProfile.countDocuments(filter),
    SundryCreditorProfile.countDocuments({ companyId: cId, status: 'Active' }),
    SundryCreditorProfile.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    items: items.map((d) => d.toJSON()),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    stats: { total: activeCount + inactiveCount, active: activeCount, inactive: inactiveCount },
  };
}

export async function updateSundryCreditor(companyId, id, payload, userId = null) {
  const cId = assertValidCompanyId(companyId);
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw errWithCode('Invalid Sundry Creditor ID.', 'INVALID_ID', 400);
  }
  const existing = await SundryCreditorProfile.findOne({ _id: id, companyId: cId });
  if (!existing) {
    throw errWithCode('Sundry Creditor Profile not found.', 'NOT_FOUND', 404);
  }
  const data = await validateAndNormalize(companyId, payload, { isUpdate: true, existing });
  Object.assign(existing, data, { updatedBy: userId || null });
  try {
    await existing.save();
  } catch (err) {
    throw handleMongoDupKey(err);
  }
  return getSundryCreditorById(companyId, existing._id);
}

export async function toggleSundryCreditorStatus(companyId, id, userId = null) {
  const cId = assertValidCompanyId(companyId);
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw errWithCode('Invalid Sundry Creditor ID.', 'INVALID_ID', 400);
  }
  const existing = await SundryCreditorProfile.findOne({ _id: id, companyId: cId });
  if (!existing) {
    throw errWithCode('Sundry Creditor Profile not found.', 'NOT_FOUND', 404);
  }
  existing.status = existing.status === 'Active' ? 'Inactive' : 'Active';
  existing.updatedBy = userId || null;
  await existing.save();
  return getSundryCreditorById(companyId, existing._id);
}

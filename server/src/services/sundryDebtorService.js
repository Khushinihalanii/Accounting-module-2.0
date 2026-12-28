import mongoose from 'mongoose';
import SundryDebtorProfile from '../models/SundryDebtorProfile.js';
import Ledger from '../models/Ledger.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import {
  BILL_ALLOCATION_METHODS,
  YES_NO_OPTIONS,
  ACCOUNT_TYPES,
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

export async function getNextSundryDebtorAccountCode(companyId) {
  const result = await previewNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.SundryDebtorAccounting,
    model: SundryDebtorProfile,
  });
  return result.code;
}

export async function allocateNextSundryDebtorAccountCode(companyId) {
  return allocateNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.SundryDebtorAccounting,
    model: SundryDebtorProfile,
  });
}

export async function lookupSundryDebtorIFSC(rawIfsc) {
  return lookupBankByIfsc(rawIfsc);
}

export async function getSundryDebtorOptions(companyId) {
  const cId = new mongoose.Types.ObjectId(companyId);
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
    ledgers,
    tdsSections,
    billAllocationMethods: BILL_ALLOCATION_METHODS,
    yesNoOptions: YES_NO_OPTIONS,
    defaultAccountType: ACCOUNT_TYPES.SUNDRY_DEBTOR,
  };
}

export async function getActiveSundryDebtorDropdown(companyId, search = '') {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId, status: 'Active' };
  const s = trimStr(search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ accountCode: rx }, { accountName: rx }, { mobile: rx }];
  }
  return SundryDebtorProfile.find(filter)
    .select('_id accountCode accountName mobile status generalLedgerId billAllocationMethod')
    .sort({ accountName: 1 })
    .limit(100)
    .lean();
}

async function validateAndNormalize(companyId, payload, { isUpdate = false, existing = null } = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const errors = {};
  const src = payload && typeof payload === 'object' ? payload : {};

  if (isUpdate && existing && src.accountCode !== undefined && trimStr(src.accountCode) !== '') {
    assertCodeImmutable(src.accountCode, existing.accountCode, 'Account Code');
  }

  const pick = (key, fallback = '') => (src[key] !== undefined ? src[key] : existing ? existing[key] : fallback);

  const accountName = trimStr(pick('accountName'));
  const fatherName = trimStr(pick('fatherName'));
  const husbandName = trimStr(pick('husbandName'));
  const dobRaw = pick('dateOfBirth', null);
  const dateOfBirth = dobRaw ? parseDateOrNull(dobRaw) : null;
  const pan = trimStr(pick('pan')).toUpperCase();
  const aadhaarNumber = trimStr(pick('aadhaarNumber')).replace(/\s+/g, '');
  const gstin = trimStr(pick('gstin')).toUpperCase();

  const address = trimStr(pick('address'));
  const country = trimStr(pick('country', 'India')) || 'India';
  const state = trimStr(pick('state'));
  const district = trimStr(pick('district'));
  const pinCode = trimStr(pick('pinCode'));

  const contactPerson = trimStr(pick('contactPerson'));
  const mobile = trimStr(pick('mobile')).replace(/\s+/g, '');
  const email = trimStr(pick('email')).toLowerCase();

  const bankAccountName = trimStr(pick('bankAccountName'));
  const bankAccountNumber = trimStr(pick('bankAccountNumber'));
  const bankIfscCode = trimStr(pick('bankIfscCode')).toUpperCase();
  const bankBranch = trimStr(pick('bankBranch'));

  const tdsParsed = src.tdsApplicable !== undefined ? parseBool(src.tdsApplicable) : existing ? Boolean(existing.tdsApplicable) : null;
  let tdsConfigurationId = pick('tdsConfigurationId', null) || null;
  let tdsSection = trimStr(pick('tdsSection'));
  const generalLedgerIdRaw = pick('generalLedgerId', null) || null;
  const billAllocationMethod = normalizeBillAllocationMethod(pick('billAllocationMethod'));

  // Step 1 validations
  if (!accountName) errors.accountName = 'AC Name is required.';
  if (dobRaw && !dateOfBirth) errors.dateOfBirth = 'Enter a valid Date of Birth.';
  if (pan && !PAN_REGEX.test(pan)) errors.pan = 'Invalid PAN format (expected e.g. ABCDE1234F).';
  if (aadhaarNumber && !AADHAAR_REGEX.test(aadhaarNumber)) errors.aadhaarNumber = 'Aadhaar must be exactly 12 digits.';
  if (gstin && !GSTIN_REGEX.test(gstin)) errors.gstin = 'Invalid 15-character GSTIN format.';

  // Step 2 validations
  if (!address) errors.address = 'Address is required.';
  if (!country) errors.country = 'Country is required.';
  if (!state) errors.state = 'State Name is required.';
  if (!district) errors.district = 'District is required.';
  if (!pinCode) {
    errors.pinCode = 'PIN Code is required.';
  } else if (isIndia(country) && !INDIAN_PIN_REGEX.test(pinCode)) {
    errors.pinCode = 'PIN Code must be a valid 6-digit Indian postal code.';
  }

  // Step 3 validations
  if (!mobile) {
    errors.mobile = 'Mobile Number is required.';
  } else if (isIndia(country) && !MOBILE_REGEX.test(mobile)) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (email && !EMAIL_REGEX.test(email)) errors.email = 'Enter a valid email address.';

  // Step 4 validations (all optional, format-checked if entered)
  if (bankIfscCode && !IFSC_REGEX.test(bankIfscCode)) {
    errors.bankIfscCode = 'Invalid IFSC format (expected e.g. SBIN0001234).';
  }

  // Step 5 validations
  if (tdsParsed === null) errors.tdsApplicable = 'TDS Applicable (Yes/No) is required.';
  if (!billAllocationMethod || !BILL_ALLOCATION_METHODS.includes(billAllocationMethod)) {
    errors.billAllocationMethod = 'Select a valid Bill Allocation Method.';
  }

  // Validate General Ledger reference (mandatory, company-scoped, active)
  let generalLedgerId = null;
  if (!generalLedgerIdRaw || !mongoose.Types.ObjectId.isValid(String(generalLedgerIdRaw))) {
    errors.generalLedgerId = 'Profile Mapping – General Ledger is required.';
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

  // Conditional TDS validation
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

  // Duplicate checks scoped per company
  const exclude = existing ? { _id: { $ne: existing._id } } : {};
  const dupChecks = [
    pan ? { pan, label: 'PAN Number' } : null,
    aadhaarNumber ? { aadhaarNumber, label: 'Aadhaar Number' } : null,
    gstin ? { gstin, label: 'GST Number' } : null,
    mobile ? { mobile, label: 'Mobile Number' } : null,
  ].filter(Boolean);

  for (const check of dupChecks) {
    const { label, ...query } = check;
    const hit = await SundryDebtorProfile.findOne({ companyId: cId, ...exclude, ...query }).select('_id accountCode').lean();
    if (hit) {
      throw errWithCode(
        `Duplicate ${label}: already registered with Sundry Debtor ${hit.accountCode}.`,
        'DUPLICATE_SUNDRY_DEBTOR',
        409
      );
    }
  }

  return {
    accountType: ACCOUNT_TYPES.SUNDRY_DEBTOR,
    accountName,
    fatherName,
    husbandName,
    dateOfBirth,
    pan,
    aadhaarNumber,
    gstin,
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
    generalLedgerId,
    billAllocationMethod,
  };
}

function handleMongoDupKey(err) {
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {}).find((k) => k !== 'companyId') || 'field';
    return errWithCode(`Duplicate Sundry Debtor ${field} already exists for this company.`, 'DUPLICATE_SUNDRY_DEBTOR', 409);
  }
  return err;
}

export async function createSundryDebtor(companyId, payload, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const data = await validateAndNormalize(companyId, payload, { isUpdate: false });
  let saved;
  try {
    saved = await saveWithCodeRetry(
      async (accountCode) => {
        const doc = new SundryDebtorProfile({
          companyId: cId,
          accountCode,
          ...data,
          status: 'Active',
          createdBy: userId || null,
          updatedBy: userId || null,
        });
        return doc.save();
      },
      () => allocateNextSundryDebtorAccountCode(cId)
    );
  } catch (err) {
    throw handleMongoDupKey(err);
  }

  return getSundryDebtorById(companyId, saved._id);
}

export async function getSundryDebtorById(companyId, id) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw errWithCode('Invalid Sundry Debtor ID.', 'INVALID_ID', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);
  const doc = await SundryDebtorProfile.findOne({ _id: id, companyId: cId })
    .populate('generalLedgerId', 'name code alias accountType')
    .populate('tdsConfigurationId', 'tdsNature ruleName tdsPercentage thresholdAmount');
  if (!doc) {
    throw errWithCode('Sundry Debtor Profile not found.', 'NOT_FOUND', 404);
  }
  return doc.toJSON();
}

export async function listSundryDebtors(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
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
    SundryDebtorProfile.find(filter)
      .populate('generalLedgerId', 'name code')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    SundryDebtorProfile.countDocuments(filter),
    SundryDebtorProfile.countDocuments({ companyId: cId, status: 'Active' }),
    SundryDebtorProfile.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    items: items.map((d) => d.toJSON()),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    stats: { total: activeCount + inactiveCount, active: activeCount, inactive: inactiveCount },
  };
}

export async function updateSundryDebtor(companyId, id, payload, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw errWithCode('Invalid Sundry Debtor ID.', 'INVALID_ID', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);
  const existing = await SundryDebtorProfile.findOne({ _id: id, companyId: cId });
  if (!existing) {
    throw errWithCode('Sundry Debtor Profile not found.', 'NOT_FOUND', 404);
  }
  const data = await validateAndNormalize(companyId, payload, { isUpdate: true, existing });
  Object.assign(existing, data, { updatedBy: userId || null });
  try {
    await existing.save();
  } catch (err) {
    throw handleMongoDupKey(err);
  }
  return getSundryDebtorById(companyId, existing._id);
}

export async function toggleSundryDebtorStatus(companyId, id, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw errWithCode('Invalid Sundry Debtor ID.', 'INVALID_ID', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);
  const existing = await SundryDebtorProfile.findOne({ _id: id, companyId: cId });
  if (!existing) {
    throw errWithCode('Sundry Debtor Profile not found.', 'NOT_FOUND', 404);
  }
  existing.status = existing.status === 'Active' ? 'Inactive' : 'Active';
  existing.updatedBy = userId || null;
  await existing.save();
  return getSundryDebtorById(companyId, existing._id);
}

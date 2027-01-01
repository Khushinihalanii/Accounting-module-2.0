import mongoose from 'mongoose';
import ServiceProviderProfile from '../models/ServiceProviderProfile.js';
import Fpo from '../models/Fpo.js';
import { VillageMaster } from '../models/VillageMaster.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { lookupBankByIfsc } from './employeeService.js';
import {
  BILL_ALLOCATION_METHODS,
  NOMINEE_RELATIONSHIPS,
} from '../config/erpDropdowns.js';
import { normalizeBillAllocationMethod } from '../config/billAllocation.js';
import { escapeRegex } from '../utils/regex.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const ACCOUNT_SUB_TYPES = ['Individual Service Provider', 'Cluster Coordinator', 'Field Supervisor', 'Community Resource Person', 'Other'];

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

export async function getNextServiceProviderAccountCode(companyId) {
  const result = await previewNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.ServiceProviderAccounting,
    model: ServiceProviderProfile,
  });
  return result.code;
}

export async function allocateNextServiceProviderAccountCode(companyId) {
  return allocateNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.ServiceProviderAccounting,
    model: ServiceProviderProfile,
  });
}

export async function lookupServiceProviderIFSC(rawIfsc) {
  return lookupBankByIfsc(rawIfsc);
}

export async function getServiceProviderOptions(companyId) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const [fpos, villages, tdsSections] = await Promise.all([
    Fpo.find({ status: 'active' }).select('_id fpoCode fpoName status').sort({ fpoCode: 1 }).lean(),
    VillageMaster.find({ status: 'active' })
      .select('_id villageCode villageName fpoId fpoCode fpoName stateName district pinCode noOfMember totalPlacementCapacityBirds')
      .sort({ villageCode: 1 })
      .lean(),
    TdsConfiguration.find({ company: cId, status: 'active' })
      .select('_id tdsNature ruleName tdsPercentage thresholdAmount')
      .sort({ tdsNature: 1 })
      .lean(),
  ]);

  return {
    fpos,
    villages,
    tdsSections,
    accountSubTypes: ACCOUNT_SUB_TYPES,
    nomineeRelationships: NOMINEE_RELATIONSHIPS,
    billAllocationMethods: BILL_ALLOCATION_METHODS,
  };
}

export async function getActiveServiceProviderDropdown(companyId, search = '') {
  const filter = { companyId: new mongoose.Types.ObjectId(companyId), status: 'Active' };
  const s = trimStr(search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ accountCode: rx }, { accountName: rx }, { serviceProviderName: rx }, { spoCode: rx }];
  }
  const rows = await ServiceProviderProfile.find(filter)
    .select('_id accountCode accountName serviceProviderName spoCode fpoId fpoName villageCode villageName')
    .sort({ serviceProviderName: 1 })
    .limit(100)
    .lean();

  return rows.map((r) => ({ ...r, id: String(r._id), _id: String(r._id) }));
}

/**
 * The form has one "Account Name / Service Provider Name" field; the record keeps it in both name
 * columns so lists, dropdowns and older screens read the same value. An older record whose two
 * names differ keeps both until somebody changes the name.
 */
function resolveProviderNames(data, existing) {
  const saved = {
    accountName: trimStr(existing?.accountName),
    serviceProviderName: trimStr(existing?.serviceProviderName),
  };
  const sent = Object.keys(saved).filter((key) => data[key] !== undefined);
  const changed = sent.filter((key) => !existing || trimStr(data[key]) !== saved[key]);
  if (changed.length === 0) return saved;

  const values = [...new Set(changed.map((key) => trimStr(data[key])).filter(Boolean))];
  const name = values[0] || '';
  if (values.length > 1) {
    const message = 'Account Name and Service Provider Name must be the same.';
    throw errWithCode(message, 'VALIDATION_ERROR', 400, { fieldErrors: { accountName: message } });
  }
  return { accountName: name, serviceProviderName: name };
}

function normalizePayload(data = {}, existing = null) {
  const nom = data.nomineeDetails || {};
  const existingNom = existing?.nomineeDetails || {};
  const tdsApplicable =
    data.tdsApplicable !== undefined ? parseBool(data.tdsApplicable) : existing ? Boolean(existing.tdsApplicable) : null;

  return {
    accountType: 'Service Provider',
    accountSubType: data.accountSubType !== undefined ? trimStr(data.accountSubType) : trimStr(existing?.accountSubType),
    ...resolveProviderNames(data, existing),
    fatherName: data.fatherName !== undefined ? trimStr(data.fatherName) : trimStr(existing?.fatherName),
    husbandName: data.husbandName !== undefined ? trimStr(data.husbandName) : trimStr(existing?.husbandName),
    dateOfBirth: data.dateOfBirth !== undefined ? parseDateOrNull(data.dateOfBirth) : existing?.dateOfBirth || null,
    dateOfJoining: data.dateOfJoining !== undefined ? parseDateOrNull(data.dateOfJoining) : existing?.dateOfJoining || null,
    spoCode: data.spoCode !== undefined ? trimStr(data.spoCode).toUpperCase() : trimStr(existing?.spoCode).toUpperCase(),
    fpoId: data.fpoId !== undefined ? data.fpoId || null : existing?.fpoId || null,
    villageId: data.villageId !== undefined ? data.villageId || null : existing?.villageId || null,
    villageCode: data.villageCode !== undefined ? trimStr(data.villageCode).toUpperCase() : trimStr(existing?.villageCode).toUpperCase(),
    address: data.address !== undefined ? trimStr(data.address) : trimStr(existing?.address),
    country: data.country !== undefined ? trimStr(data.country) : trimStr(existing?.country || 'India'),
    state: data.state !== undefined ? trimStr(data.state) : trimStr(existing?.state),
    district: data.district !== undefined ? trimStr(data.district) : trimStr(existing?.district),
    pinCode: data.pinCode !== undefined ? trimStr(data.pinCode) : trimStr(existing?.pinCode),
    mobile: data.mobile !== undefined ? trimStr(data.mobile) : trimStr(existing?.mobile),
    officialEmail:
      data.officialEmail !== undefined ? trimStr(data.officialEmail).toLowerCase() : trimStr(existing?.officialEmail).toLowerCase(),
    personalEmail:
      data.personalEmail !== undefined ? trimStr(data.personalEmail).toLowerCase() : trimStr(existing?.personalEmail).toLowerCase(),
    pan: data.pan !== undefined ? trimStr(data.pan).toUpperCase() : trimStr(existing?.pan).toUpperCase(),
    aadhaarNumber: data.aadhaarNumber !== undefined ? trimStr(data.aadhaarNumber) : trimStr(existing?.aadhaarNumber),
    bankName: data.bankName !== undefined ? trimStr(data.bankName) : trimStr(existing?.bankName),
    bankAccountNumber:
      data.bankAccountNumber !== undefined ? trimStr(data.bankAccountNumber) : trimStr(existing?.bankAccountNumber),
    bankIfscCode:
      data.bankIfscCode !== undefined ? trimStr(data.bankIfscCode).toUpperCase() : trimStr(existing?.bankIfscCode).toUpperCase(),
    bankBranch: data.bankBranch !== undefined ? trimStr(data.bankBranch) : trimStr(existing?.bankBranch),
    nomineeDetails: {
      name: nom.name !== undefined ? trimStr(nom.name) : trimStr(existingNom.name),
      relationship: nom.relationship !== undefined ? trimStr(nom.relationship) : trimStr(existingNom.relationship),
      aadhaarNumber: nom.aadhaarNumber !== undefined ? trimStr(nom.aadhaarNumber) : trimStr(existingNom.aadhaarNumber),
      bankAccountName: nom.bankAccountName !== undefined ? trimStr(nom.bankAccountName) : trimStr(existingNom.bankAccountName),
      bankAccountNumber: nom.bankAccountNumber !== undefined ? trimStr(nom.bankAccountNumber) : trimStr(existingNom.bankAccountNumber),
      bankIfscCode:
        nom.bankIfscCode !== undefined ? trimStr(nom.bankIfscCode).toUpperCase() : trimStr(existingNom.bankIfscCode).toUpperCase(),
      bankBranch: nom.bankBranch !== undefined ? trimStr(nom.bankBranch) : trimStr(existingNom.bankBranch),
      mobile: nom.mobile !== undefined ? trimStr(nom.mobile) : trimStr(existingNom.mobile),
    },
    tdsApplicable,
    tdsSection: tdsApplicable ? (data.tdsSection !== undefined ? trimStr(data.tdsSection) : trimStr(existing?.tdsSection)) : '',
    billAllocationMethod:
      normalizeBillAllocationMethod(data.billAllocationMethod !== undefined ? data.billAllocationMethod : existing?.billAllocationMethod),
  };
}

async function resolveAndValidateRelationships(companyId, fields) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const errors = {};

  // Step 1
  if (!fields.accountSubType) errors.accountSubType = 'Account Sub-Type is required.';
  if (!fields.accountName) errors.accountName = 'Account Name / Service Provider Name is required.';
  if (!fields.fatherName && !fields.husbandName) errors.fatherName = "Father's / Husband's Name is required.";
  if (!fields.dateOfBirth) errors.dateOfBirth = 'Date of Birth is required.';
  if (!fields.dateOfJoining) errors.dateOfJoining = 'Date of Joining is required.';
  if (!fields.spoCode) errors.spoCode = 'SPO Code is required.';

  // Step 2 – Resolve Village & FPO strictly from DB
  let villageDoc = null;
  if (fields.villageId && mongoose.Types.ObjectId.isValid(fields.villageId)) {
    villageDoc = await VillageMaster.findById(fields.villageId).lean();
  } else if (fields.villageCode) {
    villageDoc = await VillageMaster.findOne({ villageCode: fields.villageCode }).lean();
  }
  if (!villageDoc) {
    errors.villageCode = 'Select a valid Village Code from Village Master.';
  }

  let fpoDoc = null;
  if (fields.fpoId && mongoose.Types.ObjectId.isValid(fields.fpoId)) {
    fpoDoc = await Fpo.findById(fields.fpoId).lean();
  } else if (villageDoc?.fpoId) {
    fpoDoc = await Fpo.findById(villageDoc.fpoId).lean();
  }
  if (!fpoDoc) {
    errors.fpoId = 'Valid FPO linkage is required.';
  }

  if (!fields.address) errors.address = 'Address is required.';
  if (!fields.country) errors.country = 'Country is required.';
  if (!fields.state) errors.state = 'State Name is required.';
  if (!fields.district) errors.district = 'District is required.';
  if (!fields.pinCode) errors.pinCode = 'PIN Code is required.';
  else if (isIndia(fields.country) && !INDIAN_PIN_REGEX.test(fields.pinCode)) errors.pinCode = 'PIN Code must be 6 numeric digits.';

  // Step 3
  if (!fields.mobile) errors.mobile = 'Mobile Number is required.';
  else if (!MOBILE_REGEX.test(fields.mobile)) errors.mobile = 'Mobile Number must be a valid 10-digit Indian number.';
  if (fields.officialEmail && !EMAIL_REGEX.test(fields.officialEmail)) errors.officialEmail = 'Invalid Official Email format.';
  if (fields.personalEmail && !EMAIL_REGEX.test(fields.personalEmail)) errors.personalEmail = 'Invalid Personal Email format.';
  if (!fields.pan) errors.pan = 'PAN Number is required.';
  else if (!PAN_REGEX.test(fields.pan)) errors.pan = 'PAN must follow 10-character format (e.g., ABCDE1234F).';
  if (!fields.aadhaarNumber) errors.aadhaarNumber = 'Aadhaar Number is required.';
  else if (!AADHAAR_REGEX.test(fields.aadhaarNumber)) errors.aadhaarNumber = 'Aadhaar Number must be 12 numeric digits.';

  // Step 4
  if (!fields.bankAccountNumber) errors.bankAccountNumber = 'Bank Account Number is required.';
  if (!fields.bankIfscCode) errors.bankIfscCode = 'Bank IFSC Code is required.';
  else if (!IFSC_REGEX.test(fields.bankIfscCode)) errors.bankIfscCode = 'Bank IFSC Code must follow 11-character format.';

  // Step 5
  if (!fields.nomineeDetails.name) errors['nomineeDetails.name'] = 'Nominee Name is required.';
  if (!fields.nomineeDetails.relationship) errors['nomineeDetails.relationship'] = 'Relation with SPO is required.';
  if (!fields.nomineeDetails.aadhaarNumber) errors['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar ID is required.';
  else if (!AADHAAR_REGEX.test(fields.nomineeDetails.aadhaarNumber)) errors['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar must be 12 numeric digits.';
  if (fields.nomineeDetails.bankIfscCode && !IFSC_REGEX.test(fields.nomineeDetails.bankIfscCode)) {
    errors['nomineeDetails.bankIfscCode'] = 'Invalid Nominee Bank IFSC format.';
  }
  if (fields.nomineeDetails.mobile && !MOBILE_REGEX.test(fields.nomineeDetails.mobile)) {
    errors['nomineeDetails.mobile'] = 'Nominee Mobile must be 10 numeric digits.';
  }

  // Step 6
  if (fields.tdsApplicable === null || typeof fields.tdsApplicable !== 'boolean') {
    errors.tdsApplicable = 'TDS Applicable (Yes/No) is required.';
  } else if (fields.tdsApplicable) {
    if (!fields.tdsSection) errors.tdsSection = 'TDS Under Section is required when TDS Applicable is Yes.';
    else {
      const ok = await TdsConfiguration.exists({ company: cId, tdsNature: fields.tdsSection, status: 'active' });
      if (!ok) errors.tdsSection = `TDS Section "${fields.tdsSection}" is not active for this company.`;
    }
  }
  if (!fields.billAllocationMethod || !BILL_ALLOCATION_METHODS.includes(fields.billAllocationMethod)) {
    errors.billAllocationMethod = `Bill Allocation Method must be one of: ${BILL_ALLOCATION_METHODS.join(', ')}.`;
  }

  if (Object.keys(errors).length) {
    throw errWithCode(Object.values(errors)[0], 'VALIDATION_ERROR', 400, { fieldErrors: errors });
  }

  return { fpoDoc, villageDoc };
}

async function assertNoDuplicates(companyId, fields, excludeId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const checks = [
    { field: 'spoCode', value: fields.spoCode, label: 'SPO Code' },
    { field: 'pan', value: fields.pan, label: 'PAN Number' },
    { field: 'aadhaarNumber', value: fields.aadhaarNumber, label: 'Aadhaar Number' },
    { field: 'mobile', value: fields.mobile, label: 'Mobile Number' },
  ];
  for (const c of checks) {
    if (!c.value) continue;
    const q = { companyId: cId, [c.field]: c.value };
    if (excludeId) q._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
    if (await ServiceProviderProfile.exists(q)) {
      throw errWithCode(`A Service Provider with this ${c.label} already exists in this company.`, 'DUPLICATE_SERVICE_PROVIDER', 409, {
        fieldErrors: { [c.field]: `${c.label} is already registered.` },
      });
    }
  }
}

export async function createServiceProvider(companyId, payload, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const fields = normalizePayload(payload, null);
  const { fpoDoc, villageDoc } = await resolveAndValidateRelationships(cId, fields);
  await assertNoDuplicates(cId, fields);

  const saved = await saveWithCodeRetry(
    async (accountCode) => {
      const doc = new ServiceProviderProfile({
        companyId: cId,
        accountCode,
        ...fields,
        fpoId: fpoDoc._id,
        fpoName: fpoDoc.fpoName,
        villageId: villageDoc._id,
        villageCode: villageDoc.villageCode,
        villageName: villageDoc.villageName,
        // Computed strictly from actual linked DB records (never accept frontend values)
        membersAssigned: Number(villageDoc.noOfMember || 0),
        totalPlacementCapacity: Number(villageDoc.totalPlacementCapacityBirds || 0),
        status: 'Active',
        createdBy: userId || null,
        updatedBy: userId || null,
      });
      return doc.save();
    },
    () => allocateNextServiceProviderAccountCode(cId)
  );
  return getServiceProviderById(companyId, saved._id);
}

export async function getServiceProviderById(companyId, id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) throw errWithCode('Invalid Service Provider ID.', 'INVALID_ID', 400);
  const doc = await ServiceProviderProfile.findOne({ _id: id, companyId: new mongoose.Types.ObjectId(companyId) })
    .populate('fpoId', 'fpoCode fpoName status')
    .populate('villageId', 'villageCode villageName district stateName noOfMember totalPlacementCapacityBirds')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');
  if (!doc) throw errWithCode('Service Provider Profile not found.', 'NOT_FOUND', 404);
  return doc;
}

export async function listServiceProviders(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };
  if (query.status === 'Active' || query.status === 'Inactive') filter.status = query.status;
  if (query.accountSubType) filter.accountSubType = query.accountSubType;
  if (query.search && trimStr(query.search)) {
    const rx = new RegExp(escapeRegex(trimStr(query.search)), 'i');
    filter.$or = [{ accountCode: rx }, { accountName: rx }, { serviceProviderName: rx }, { spoCode: rx }, { villageCode: rx }, { mobile: rx }];
  }
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [serviceProviders, total, activeCount, inactiveCount] = await Promise.all([
    ServiceProviderProfile.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .then((docs) => docs.map((d) => d.toJSON())),
    ServiceProviderProfile.countDocuments(filter),
    ServiceProviderProfile.countDocuments({ companyId: cId, status: 'Active' }),
    ServiceProviderProfile.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    serviceProviders,
    summary: { total: activeCount + inactiveCount, activeCount, inactiveCount },
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function updateServiceProvider(companyId, id, payload, userId = null) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) throw errWithCode('Invalid Service Provider ID.', 'INVALID_ID', 400);
  const cId = new mongoose.Types.ObjectId(companyId);
  const existing = await ServiceProviderProfile.findOne({ _id: id, companyId: cId });
  if (!existing) throw errWithCode('Service Provider Profile not found.', 'NOT_FOUND', 404);

  if (payload.accountCode !== undefined) assertCodeImmutable(existing.accountCode, payload.accountCode, 'Account Code');

  const fields = normalizePayload(payload, existing);
  const { fpoDoc, villageDoc } = await resolveAndValidateRelationships(cId, fields);
  await assertNoDuplicates(cId, fields, existing._id);

  Object.assign(existing, {
    ...fields,
    fpoId: fpoDoc._id,
    fpoName: fpoDoc.fpoName,
    villageId: villageDoc._id,
    villageCode: villageDoc.villageCode,
    villageName: villageDoc.villageName,
    membersAssigned: Number(villageDoc.noOfMember || 0),
    totalPlacementCapacity: Number(villageDoc.totalPlacementCapacityBirds || 0),
    updatedBy: userId || existing.updatedBy,
  });
  await existing.save();
  return getServiceProviderById(companyId, existing._id);
}

export async function toggleServiceProviderStatus(companyId, id, userId = null) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) throw errWithCode('Invalid Service Provider ID.', 'INVALID_ID', 400);
  const existing = await ServiceProviderProfile.findOne({ _id: id, companyId: new mongoose.Types.ObjectId(companyId) });
  if (!existing) throw errWithCode('Service Provider Profile not found.', 'NOT_FOUND', 404);
  existing.status = existing.status === 'Active' ? 'Inactive' : 'Active';
  existing.updatedBy = userId || existing.updatedBy;
  await existing.save();
  return getServiceProviderById(companyId, existing._id);
}

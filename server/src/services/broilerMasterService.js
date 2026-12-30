import mongoose from 'mongoose';
import BroilerShg from '../models/BroilerShg.js';
import BroilerMember, { FARM_TYPES, ID_CARD_TYPES, BIRDS_REARED_BY_OPTIONS } from '../models/BroilerMember.js';
import BroilerMemberShed, { ROOF_TYPES, FLOOR_TYPES, EB_PHASES, WATER_SOURCES } from '../models/BroilerMemberShed.js';
import BroilerSupervisorMapping from '../models/BroilerSupervisorMapping.js';
import BroilerAgreement from '../models/BroilerAgreement.js';
import Branch from '../models/Branch.js';
import Fpo from '../models/Fpo.js';
import { VillageMaster } from '../models/VillageMaster.js';
import Employee from '../models/Employee.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import {
  validateBankAccountName,
  validateBankAccountNumber,
  validateBankName,
} from '../utils/bankValidation.js';
import { lookupBankByIfsc } from './employeeService.js';
import { escapeRegex } from '../utils/regex.js';
import { assertDocumentBranchAccess } from '../utils/branchAccess.js';
import { authorizeNewBranch, readableBranchFilter, readableMemberFilter } from '../utils/broilerBranchScope.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

function err(message, code = 'VALIDATION_ERROR', statusCode = 400, details = null) {
  const e = new Error(message);
  e.code = code;
  e.statusCode = statusCode;
  if (details) e.details = details;
  return e;
}

const trimStr = (v) => (v === undefined || v === null ? '' : String(v).trim());
const toOid = (id, label = 'ID') => {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    throw err(`Invalid ${label}.`, 'INVALID_ID', 400);
  }
  return new mongoose.Types.ObjectId(id);
};

const parseDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const dupErr = (e, label) => {
  if (e?.code === 11000) {
    const field = Object.keys(e.keyPattern || {}).find((k) => k !== 'companyId') || 'field';
    return err(`Duplicate ${label}: ${field} already exists.`, 'DUPLICATE_RECORD', 409);
  }
  return e;
};

/** `currentBranchId` is the branch already on the record; only a different branch has to be authorized again. */
async function verifyOrgRefs(cId, { branchId, fpoId, villageId }, req, currentBranchId = null) {
  const bId = toOid(branchId, 'Branch ID');
  const fId = toOid(fpoId, 'FPO ID');
  const vId = toOid(villageId, 'Village ID');
  const [branch, fpo, village] = await Promise.all([
    Branch.findOne({ _id: bId, company: cId }).select('_id name').lean(),
    Fpo.findOne({ _id: fId, status: 'active' }).select('_id fpoCode fpoName').lean(),
    VillageMaster.findOne({ _id: vId, status: 'active' }).select('_id villageCode villageName').lean(),
  ]);
  if (!branch) throw err('Selected Branch does not belong to this company.', 'VALIDATION_ERROR', 400);
  if (!fpo) throw err('Selected FPO does not exist or is inactive.', 'VALIDATION_ERROR', 400);
  if (!village) throw err('Selected Village does not exist or is inactive.', 'VALIDATION_ERROR', 400);
  if (String(currentBranchId || '') !== String(bId)) await authorizeNewBranch(req, cId, bId);
  return { bId, fId, vId };
}

// Lookups & IFSC
export async function getBroilerLookups(companyId, req) {
  const cId = toOid(companyId, 'Company ID');
  const branchScope = await readableBranchFilter(req, cId);
  const inScope = branchScope === undefined ? {} : { branchId: branchScope };
  const [branches, fpos, villages, employees, shgs, members] = await Promise.all([
    Branch.find({ company: cId, ...(branchScope === undefined ? {} : { _id: branchScope }) }).select('_id name code').sort({ name: 1 }).lean(),
    Fpo.find({ status: 'active' }).select('_id fpoCode fpoName').sort({ fpoCode: 1 }).lean(),
    VillageMaster.find({ status: 'active' }).select('_id villageCode villageName fpoId district').sort({ villageCode: 1 }).lean(),
    Employee.find({ companyId: cId }).select('_id employeeCode fullName designation').sort({ fullName: 1 }).lean(),
    BroilerShg.find({ companyId: cId, status: 'Active', ...inScope }).select('_id shgCode shgName fpoId villageId').sort({ shgName: 1 }).lean(),
    BroilerMember.find({ companyId: cId, status: 'Active', ...inScope }).select('_id memberCode memberName mobile fpoId villageId branchId').sort({ memberName: 1 }).lean(),
  ]);
  return {
    branches, fpos, villages, employees, shgs, members,
    farmTypes: FARM_TYPES,
    idCardTypes: ID_CARD_TYPES,
    birdsRearedByOptions: BIRDS_REARED_BY_OPTIONS,
    roofTypes: ROOF_TYPES,
    floorTypes: FLOOR_TYPES,
    ebPhases: EB_PHASES,
    waterSources: WATER_SOURCES,
  };
}

export const lookupBroilerIfsc = (ifscCode) => lookupBankByIfsc(ifscCode);

export async function getNextMemberCode(companyId) {
  const cId = toOid(companyId, 'Company ID');
  const result = await previewNextCode({
    companyId: cId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BroilerMember,
    model: BroilerMember,
  });
  return result.code;
}

// 1. SHG Master
export async function listShgs(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  const branchScope = await readableBranchFilter(req, cId, query.branchId);
  if (branchScope !== undefined) filter.branchId = branchScope;
  if (query.status && ['Active', 'Inactive'].includes(query.status)) filter.status = query.status;
  const s = trimStr(query.search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ shgCode: rx }, { shgName: rx }, { leaderName: rx }];
  }
  const items = await BroilerShg.find(filter)
    .populate('branchId', 'name code')
    .populate('fpoId', 'fpoCode fpoName')
    .populate('villageId', 'villageCode villageName')
    .sort({ createdAt: -1 })
    .lean();
  return { items, total: items.length };
}

/** Same rule as the unique index of BroilerShg. Checked here too, because production does not build indexes on its own. */
async function assertShgNameFree(cId, { fpoId, villageId, shgName }, excludeId = null) {
  const hit = await BroilerShg.findOne({ companyId: cId, fpoId, villageId, shgName, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })
    .collation({ locale: 'en', strength: 2 })
    .select('shgCode')
    .lean();
  if (hit) throw err(`Duplicate SHG: this name already exists in the same FPO and Village (${hit.shgCode}).`, 'DUPLICATE_RECORD', 409);
}

export async function createShg(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const shgName = trimStr(payload.shgName);
  if (!shgName) throw err('SHG Name is required.');
  const { bId, fId, vId } = await verifyOrgRefs(cId, payload, req);
  await assertShgNameFree(cId, { fpoId: fId, villageId: vId, shgName });
  try {
    const saved = await saveWithCodeRetry(
      async (shgCode) => new BroilerShg({
        companyId: cId, branchId: bId, fpoId: fId, villageId: vId, shgCode, shgName,
        leaderName: trimStr(payload.leaderName), formationDate: parseDate(payload.formationDate),
        status: 'Active', createdBy: userId || null, updatedBy: userId || null,
      }).save(),
      () => allocateNextCode({ companyId: cId, branchId: null, ...MASTER_CODE_CONFIG.BroilerShg, model: BroilerShg })
    );
    return BroilerShg.findById(saved._id).populate('branchId', 'name code').populate('fpoId', 'fpoCode fpoName').populate('villageId', 'villageCode villageName').lean();
  } catch (e) { throw dupErr(e, 'SHG'); }
}

export async function updateShg(companyId, id, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerShg.findOne({ _id: toOid(id, 'SHG ID'), companyId: cId });
  if (!doc) throw err('SHG not found.', 'NOT_FOUND', 404);
  assertDocumentBranchAccess(req, doc.branchId, 'update SHGs for');
  if (payload.shgName !== undefined) {
    const n = trimStr(payload.shgName);
    if (!n) throw err('SHG Name cannot be empty.');
    await assertShgNameFree(cId, { fpoId: doc.fpoId, villageId: doc.villageId, shgName: n }, doc._id);
    doc.shgName = n;
  }
  if (payload.leaderName !== undefined) doc.leaderName = trimStr(payload.leaderName);
  if (payload.formationDate !== undefined) doc.formationDate = parseDate(payload.formationDate);
  doc.updatedBy = userId || null;
  try { await doc.save(); } catch (e) { throw dupErr(e, 'SHG'); }
  return doc.toJSON();
}

export async function toggleShgStatus(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerShg.findOne({ _id: toOid(id, 'SHG ID'), companyId: cId });
  if (!doc) throw err('SHG not found.', 'NOT_FOUND', 404);
  assertDocumentBranchAccess(req, doc.branchId, 'update SHGs for');
  doc.status = doc.status === 'Active' ? 'Inactive' : 'Active';
  doc.updatedBy = userId || null;
  await doc.save();
  return doc.toJSON();
}

// 2. Member / Didi Master
async function validateMember(cId, payload, existing = null, req) {
  const pick = (k, d = '') => (payload[k] !== undefined ? payload[k] : existing ? existing[k] : d);
  const memberName = trimStr(pick('memberName'));
  const mobile = trimStr(pick('mobile')).replace(/\s+/g, '');
  const email = trimStr(pick('email')).toLowerCase();
  const pan = trimStr(pick('pan')).toUpperCase();
  const aadhaarNumber = trimStr(pick('aadhaarNumber')).replace(/\s+/g, '');
  const bankAccountName = trimStr(pick('bankAccountName'));
  const bankAccountNumber = payload.bankAccountNumber !== undefined
    ? (typeof payload.bankAccountNumber === 'number' ? payload.bankAccountNumber : trimStr(payload.bankAccountNumber))
    : trimStr(existing?.bankAccountNumber);
  const bankIfscCode = trimStr(pick('bankIfscCode')).toUpperCase();
  const bankName = trimStr(pick('bankName'));
  const bankBranch = trimStr(pick('bankBranch'));
  const kycStatus = ['Pending', 'Verified', 'Rejected'].includes(pick('kycStatus', 'Pending')) ? pick('kycStatus', 'Pending') : 'Pending';

  const errors = {};
  if (!memberName) errors.memberName = 'Member Name is required.';
  if (!mobile || !MOBILE_REGEX.test(mobile)) errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  if (email && !EMAIL_REGEX.test(email)) errors.email = 'Invalid email format.';
  if (pan && !PAN_REGEX.test(pan)) errors.pan = 'Invalid PAN format.';
  if (aadhaarNumber && !AADHAAR_REGEX.test(aadhaarNumber)) errors.aadhaarNumber = 'Aadhaar must be exactly 12 digits.';
  const bHolderErr = validateBankAccountName(bankAccountName, { required: false });
  if (bHolderErr) errors.bankAccountName = bHolderErr;
  const bNumErr = validateBankAccountNumber(bankAccountNumber, { required: false });
  if (bNumErr) errors.bankAccountNumber = bNumErr;
  const bNameErr = validateBankName(bankName, { required: false });
  if (bNameErr) errors.bankName = bNameErr;
  if (bankIfscCode && !IFSC_REGEX.test(bankIfscCode)) errors.bankIfscCode = 'Invalid IFSC format.';

  // Featz Soft General & Farm Info validations
  const farmType = trimStr(pick('farmType', 'Own'));
  if (farmType && !FARM_TYPES.includes(farmType)) errors.farmType = 'Select a valid Farm Type.';

  const parseOptNum = (raw) => (raw === '' || raw === null || raw === undefined ? null : Number(raw));
  const farmCapacitySqFt = parseOptNum(pick('farmCapacitySqFt', 0)) ?? 0;
  if (!Number.isFinite(farmCapacitySqFt) || farmCapacitySqFt < 0) errors.farmCapacitySqFt = 'Farm Capacity cannot be negative.';

  const waterTanks = parseOptNum(pick('waterTanks', 0)) ?? 0;
  if (!Number.isInteger(waterTanks) || waterTanks < 0) errors.waterTanks = 'Water Tanks must be a non-negative integer.';

  const farmStatus = ['Active', 'Inactive'].includes(pick('farmStatus', 'Active')) ? pick('farmStatus', 'Active') : 'Active';

  const idCardType = trimStr(pick('idCardType'));
  const idCardNumber = trimStr(pick('idCardNumber')).toUpperCase();
  if (idCardType && !ID_CARD_TYPES.includes(idCardType)) errors.idCardType = 'Select a valid ID Card Type.';
  if (idCardType && !idCardNumber) errors.idCardNumber = 'ID Card Number is required when ID Card Type is selected.';

  const latitude = parseOptNum(pick('latitude', null));
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
    errors.latitude = 'Latitude must be between -90 and 90.';
  }
  const longitude = parseOptNum(pick('longitude', null));
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    errors.longitude = 'Longitude must be between -180 and 180.';
  }
  const distanceFromBranchKm = parseOptNum(pick('distanceFromBranchKm', null));
  if (distanceFromBranchKm !== null && (!Number.isFinite(distanceFromBranchKm) || distanceFromBranchKm < 0)) {
    errors.distanceFromBranchKm = 'Distance from Branch cannot be negative.';
  }
  const locationAddress = trimStr(pick('locationAddress'));

  // Part 3 – Membership Info
  const dateOfMembership = parseDate(pick('dateOfMembership', null));
  if (dateOfMembership && dateOfMembership > new Date()) {
    errors.dateOfMembership = 'Date of Membership cannot be in the future.';
  }
  const agreementSigned = Boolean(pick('agreementSigned', false));

  // Part 4 – Address Info
  const address = trimStr(pick('address'));
  const country = trimStr(pick('country', 'India')) || 'India';
  const state = trimStr(pick('state'));
  const district = trimStr(pick('district'));
  const pinCode = trimStr(pick('pinCode'));
  if (pinCode && country.toLowerCase() === 'india' && !/^[1-9][0-9]{5}$/.test(pinCode)) {
    errors.pinCode = 'PIN Code must be a valid 6-digit Indian postal code.';
  }

  // Part 6 – Official Email
  const officialEmail = trimStr(pick('officialEmail')).toLowerCase();
  if (officialEmail && !EMAIL_REGEX.test(officialEmail)) {
    errors.officialEmail = 'Invalid Official Email format.';
  }

  // Part 7 – Director Info (conditional 8-digit DIN)
  const isDirector = Boolean(pick('isDirector', false));
  const dinNumber = isDirector ? trimStr(pick('dinNumber')) : '';
  if (isDirector) {
    if (!dinNumber) errors.dinNumber = 'DIN Number is required when Is Director is Yes.';
    else if (!/^\d{8}$/.test(dinNumber)) errors.dinNumber = 'DIN Number must be exactly 8 digits.';
  }

  // Part 8 – Birds Rearing Info
  const birdsRearedBy = trimStr(pick('birdsRearedBy'));
  if (birdsRearedBy && !BIRDS_REARED_BY_OPTIONS.includes(birdsRearedBy)) {
    errors.birdsRearedBy = 'Select a valid Birds Reared By option.';
  }
  const rawCt = payload.caretakerDetails !== undefined ? payload.caretakerDetails : existing?.caretakerDetails || {};
  const caretakerDetails = {
    name: trimStr(rawCt?.name),
    relation: trimStr(rawCt?.relation),
    mobile: trimStr(rawCt?.mobile).replace(/\s+/g, ''),
    address: trimStr(rawCt?.address),
    notes: trimStr(rawCt?.notes),
  };
  if (caretakerDetails.mobile && !MOBILE_REGEX.test(caretakerDetails.mobile)) {
    errors.caretakerMobile = 'Caretaker mobile must be a valid 10-digit Indian number.';
  }

  // Part 10 & 11 – Separate Shed & Insurance Nominees
  const normalizeNominee = (raw, label, errKey) => {
    const n = raw || {};
    const out = {
      name: trimStr(n.name),
      relationship: trimStr(n.relationship),
      aadhaarNumber: trimStr(n.aadhaarNumber).replace(/\s+/g, ''),
      bankAccountName: trimStr(n.bankAccountName),
      bankAccountNumber: typeof n.bankAccountNumber === 'number' ? n.bankAccountNumber : trimStr(n.bankAccountNumber),
      bankIfscCode: trimStr(n.bankIfscCode).toUpperCase(),
      bankBranch: trimStr(n.bankBranch),
      mobile: trimStr(n.mobile).replace(/\s+/g, ''),
    };
    if (out.aadhaarNumber && !AADHAAR_REGEX.test(out.aadhaarNumber)) errors[`${errKey}Aadhaar`] = `${label} Aadhaar must be 12 digits.`;
    if (out.mobile && !MOBILE_REGEX.test(out.mobile)) errors[`${errKey}Mobile`] = `${label} mobile must be 10 digits.`;
    if (out.bankIfscCode && !IFSC_REGEX.test(out.bankIfscCode)) errors[`${errKey}Ifsc`] = `${label} IFSC format is invalid.`;
    const nh = validateBankAccountName(out.bankAccountName, { required: false });
    if (nh) errors[`${errKey}BankAccountName`] = nh;
    const nn = validateBankAccountNumber(out.bankAccountNumber, { required: false });
    if (nn) errors[`${errKey}BankAccountNumber`] = nn;
    out.bankAccountNumber = String(out.bankAccountNumber || '');
    return out;
  };
  const shedNominee = normalizeNominee(
    payload.shedNominee !== undefined ? payload.shedNominee : existing?.shedNominee,
    'Shed Nominee',
    'shedNominee'
  );
  const insuranceNominee = normalizeNominee(
    payload.insuranceNominee !== undefined ? payload.insuranceNominee : existing?.insuranceNominee,
    'Insurance Nominee',
    'insuranceNominee'
  );

  if (Object.keys(errors).length) throw err(Object.values(errors)[0], 'VALIDATION_ERROR', 400, { fieldErrors: errors });

  let supervisorId = null;
  const rawSup = pick('supervisorId', null);
  if (rawSup) {
    supervisorId = toOid(rawSup, 'Supervisor ID');
    const supOk = await Employee.exists({ _id: supervisorId, companyId: cId });
    if (!supOk) throw err('Selected Supervisor does not belong to this company.', 'VALIDATION_ERROR', 400);
  }

  const exclude = existing ? { _id: { $ne: existing._id } } : {};
  const dupChecks = [
    mobile ? { mobile, label: 'Mobile Number' } : null,
    pan ? { pan, label: 'PAN Number' } : null,
    aadhaarNumber ? { aadhaarNumber, label: 'Aadhaar Number' } : null,
  ].filter(Boolean);
  for (const chk of dupChecks) {
    const { label, ...q } = chk;
    const hit = await BroilerMember.findOne({ companyId: cId, ...exclude, ...q }).select('_id memberCode').lean();
    if (hit) throw err(`Duplicate ${label}: already registered with Member ${hit.memberCode}.`, 'DUPLICATE_RECORD', 409);
  }

  const refs = await verifyOrgRefs(cId, {
    branchId: pick('branchId'),
    fpoId: pick('fpoId'),
    villageId: pick('villageId'),
  }, req, existing?.branchId);
  let shgId = null;
  const rawShg = pick('shgId', null);
  if (rawShg) {
    shgId = toOid(rawShg, 'SHG ID');
    const shg = await BroilerShg.findOne({ _id: shgId, companyId: cId }).select('branchId').lean();
    if (!shg) throw err('Selected SHG does not belong to this company.', 'VALIDATION_ERROR', 400);
    // A transferred Member keeps the SHG of the earlier branch, so an unchanged SHG is not checked again
    if (String(existing?.shgId || '') !== String(shgId)) assertDocumentBranchAccess(req, shg.branchId, 'use SHGs of');
  }

  return {
    branchId: refs.bId, fpoId: refs.fId, villageId: refs.vId, shgId, supervisorId,
    accountType: 'Member / Didi',
    memberName, fatherName: trimStr(pick('fatherName')), husbandName: trimStr(pick('husbandName')),
    dob: parseDate(pick('dob', null)),
    dateOfMembership, agreementSigned,
    address, country, state, district, pinCode,
    mobile, officialEmail, email, pan, aadhaarNumber, kycStatus,
    isDirector, dinNumber,
    birdsRearedBy, caretakerDetails,
    farmType, farmCapacitySqFt, waterTanks, farmStatus, idCardType, idCardNumber,
    latitude, longitude, locationAddress, distanceFromBranchKm,
    bankAccountName, bankAccountNumber: String(bankAccountNumber || ''), bankIfscCode, bankName, bankBranch,
    shedNominee, insuranceNominee,
  };
}

export async function listMembers(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  const branchScope = await readableBranchFilter(req, cId, query.branchId);
  if (branchScope !== undefined) filter.branchId = branchScope;
  if (query.status && ['Active', 'Inactive'].includes(query.status)) filter.status = query.status;
  const s = trimStr(query.search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ memberCode: rx }, { memberName: rx }, { mobile: rx }, { pan: rx }];
  }
  const items = await BroilerMember.find(filter)
    .populate('branchId', 'name code')
    .populate('fpoId', 'fpoCode fpoName')
    .populate('villageId', 'villageCode villageName')
    .populate('shgId', 'shgCode shgName')
    .populate('supervisorId', 'employeeCode fullName designation')
    .sort({ createdAt: -1 });
  const ids = items.map((d) => d._id);
  const counts = ids.length
    ? await BroilerMemberShed.aggregate([
        { $match: { companyId: cId, memberId: { $in: ids }, status: { $ne: 'Inactive' } } },
        { $group: { _id: '$memberId', count: { $sum: 1 } } },
      ])
    : [];
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  return {
    items: items.map((d) => ({ ...d.toJSON(), numberOfSheds: countMap.get(String(d._id)) || 0 })),
    total: items.length,
  };
}

export async function createMember(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const data = await validateMember(cId, payload, null, req);
  try {
    const saved = await saveWithCodeRetry(
      async (memberCode) => new BroilerMember({
        companyId: cId, memberCode, ...data, status: 'Active', createdBy: userId || null, updatedBy: userId || null,
      }).save(),
      () => allocateNextCode({ companyId: cId, branchId: null, ...MASTER_CODE_CONFIG.BroilerMember, model: BroilerMember })
    );
    const out = await BroilerMember.findById(saved._id).populate('branchId', 'name code').populate('fpoId', 'fpoCode fpoName').populate('villageId', 'villageCode villageName').populate('shgId', 'shgCode shgName');
    return out.toJSON();
  } catch (e) { throw dupErr(e, 'Member'); }
}

export async function updateMember(companyId, id, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerMember.findOne({ _id: toOid(id, 'Member ID'), companyId: cId });
  if (!doc) throw err('Member not found.', 'NOT_FOUND', 404);
  assertDocumentBranchAccess(req, doc.branchId, 'update Members for');
  const data = await validateMember(cId, payload, doc, req);
  Object.assign(doc, data, { updatedBy: userId || null });
  try { await doc.save(); } catch (e) { throw dupErr(e, 'Member'); }
  return doc.toJSON();
}

export async function toggleMemberStatus(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerMember.findOne({ _id: toOid(id, 'Member ID'), companyId: cId });
  if (!doc) throw err('Member not found.', 'NOT_FOUND', 404);
  assertDocumentBranchAccess(req, doc.branchId, 'update Members for');
  doc.status = doc.status === 'Active' ? 'Inactive' : 'Active';
  doc.updatedBy = userId || null;
  await doc.save();
  return doc.toJSON();
}

// 3. Member Shed Master
export async function listMemberSheds(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  if (query.status) filter.status = query.status;
  const memberScope = await readableMemberFilter(req, cId, query.branchId);
  if (memberScope) filter.memberId = memberScope;
  if (query.memberId && mongoose.Types.ObjectId.isValid(String(query.memberId))) {
    filter.memberId = { ...filter.memberId, $eq: new mongoose.Types.ObjectId(query.memberId) };
  }
  const s = trimStr(query.search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ shedCode: rx }, { shedName: rx }];
  }
  const items = await BroilerMemberShed.find(filter)
    .populate('memberId', 'memberCode memberName farmCapacitySqFt')
    .populate('branchId', 'name code')
    .populate('fpoId', 'fpoCode fpoName')
    .populate('villageId', 'villageCode villageName')
    .sort({ createdAt: -1 })
    .lean();
  return { items, total: items.length };
}

/** Sheds and agreements belong to a Member, who may have moved to another branch since they were saved. */
async function assertMemberBranchAccess(req, cId, doc, actionLabel) {
  const member = await BroilerMember.findOne({ _id: doc.memberId, companyId: cId }).select('branchId').lean();
  assertDocumentBranchAccess(req, member?.branchId || doc.branchId, actionLabel);
}

function validateShedExtras(payload, existing = null) {
  const pick = (k, d = '') => (payload[k] !== undefined ? payload[k] : existing ? existing[k] : d);
  const parseOptNum = (raw) => (raw === '' || raw === null || raw === undefined ? null : Number(raw));

  const roofType = trimStr(pick('roofType'));
  const floorType = trimStr(pick('floorType'));
  const ebPhase = trimStr(pick('ebPhase'));
  const waterSource = trimStr(pick('waterSource'));
  if (roofType && !ROOF_TYPES.includes(roofType)) throw err('Select a valid Roof Type.');
  if (floorType && !FLOOR_TYPES.includes(floorType)) throw err('Select a valid Floor Type.');
  if (ebPhase && !EB_PHASES.includes(ebPhase)) throw err('Select a valid EB Phase.');
  if (waterSource && !WATER_SOURCES.includes(waterSource)) throw err('Select a valid Water Source.');

  const phValue = parseOptNum(pick('phValue', null));
  if (phValue !== null && (!Number.isFinite(phValue) || phValue < 0 || phValue > 14)) {
    throw err('pH Value must be between 0 and 14.');
  }
  const waterTanks = parseOptNum(pick('waterTanks', 0)) ?? 0;
  if (!Number.isInteger(waterTanks) || waterTanks < 0) {
    throw err('Number of Water Tanks must be a non-negative integer.');
  }
  const lengthFt = parseOptNum(pick('lengthFt', null));
  const widthFt = parseOptNum(pick('widthFt', null));
  if (lengthFt !== null && (!Number.isFinite(lengthFt) || lengthFt <= 0)) {
    throw err('Length (Ft) must be a positive number.');
  }
  if (widthFt !== null && (!Number.isFinite(widthFt) || widthFt <= 0)) {
    throw err('Width (Ft) must be a positive number.');
  }

  let shedAreaSqFt = parseOptNum(pick('shedAreaSqFt', null));
  if (lengthFt !== null && widthFt !== null) {
    shedAreaSqFt = Math.round(lengthFt * widthFt * 100) / 100;
  }
  if (!Number.isFinite(shedAreaSqFt) || shedAreaSqFt <= 0) {
    throw err('Shed Capacity (Sq.Ft.) must be a positive number (provide Length & Width or Capacity).');
  }
  return { roofType, floorType, ebPhase, waterSource, phValue, waterTanks, lengthFt, widthFt, shedAreaSqFt };
}

export async function createMemberShed(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const memberId = toOid(payload.memberId, 'Member ID');
  const member = await BroilerMember.findOne({ _id: memberId, companyId: cId }).lean();
  if (!member) throw err('Selected Member does not belong to this company.', 'VALIDATION_ERROR', 400);
  assertDocumentBranchAccess(req, member.branchId, 'create Member Sheds for');
  const shedName = trimStr(payload.shedName);
  const maxBirdCapacity = Number(payload.maxBirdCapacity);
  if (!shedName) throw err('Shed Name is required.');
  if (!Number.isFinite(maxBirdCapacity) || maxBirdCapacity <= 0) throw err('Maximum Bird Capacity must be a positive number.');

  const extras = validateShedExtras(payload, null);
  if (member.farmCapacitySqFt > 0) {
    const agg = await BroilerMemberShed.aggregate([
      { $match: { companyId: cId, memberId, status: { $ne: 'Inactive' } } },
      { $group: { _id: null, used: { $sum: '$shedAreaSqFt' } } },
    ]);
    const used = agg[0]?.used || 0;
    if (used + extras.shedAreaSqFt > member.farmCapacitySqFt) {
      throw err(`Total shed capacity (${used + extras.shedAreaSqFt} sq.ft) exceeds member approved farm capacity (${member.farmCapacitySqFt} sq.ft).`, 'VALIDATION_ERROR', 400);
    }
  }

  const refs = await verifyOrgRefs(cId, {
    branchId: payload.branchId || member.branchId,
    fpoId: payload.fpoId || member.fpoId,
    villageId: payload.villageId || member.villageId,
  }, req, member.branchId);

  try {
    const saved = await saveWithCodeRetry(
      async (shedCode) => new BroilerMemberShed({
        companyId: cId, branchId: refs.bId, fpoId: refs.fId, villageId: refs.vId, memberId,
        shedCode, shedName,
        shedType: ['Deep Litter', 'Semi-Closed', 'EC', 'Other'].includes(payload.shedType) ? payload.shedType : 'Deep Litter',
        ...extras, maxBirdCapacity,
        ownershipType: ['Owned', 'Leased', 'Family'].includes(payload.ownershipType) ? payload.ownershipType : 'Owned',
        status: 'Active', createdBy: userId || null, updatedBy: userId || null,
      }).save(),
      () => allocateNextCode({ companyId: cId, branchId: null, ...MASTER_CODE_CONFIG.BroilerMemberShed, model: BroilerMemberShed })
    );
    return BroilerMemberShed.findById(saved._id).populate('memberId', 'memberCode memberName').populate('villageId', 'villageCode villageName').lean();
  } catch (e) { throw dupErr(e, 'Member Shed'); }
}

export async function updateMemberShed(companyId, id, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerMemberShed.findOne({ _id: toOid(id, 'Shed ID'), companyId: cId });
  if (!doc) throw err('Member Shed not found.', 'NOT_FOUND', 404);
  await assertMemberBranchAccess(req, cId, doc, 'update Member Sheds for');
  if (payload.shedName !== undefined) {
    const n = trimStr(payload.shedName);
    if (!n) throw err('Shed Name cannot be empty.');
    doc.shedName = n;
  }
  if (payload.shedType && ['Deep Litter', 'Semi-Closed', 'EC', 'Other'].includes(payload.shedType)) doc.shedType = payload.shedType;
  if (payload.ownershipType && ['Owned', 'Leased', 'Family'].includes(payload.ownershipType)) doc.ownershipType = payload.ownershipType;
  if (payload.maxBirdCapacity !== undefined) {
    const cap = Number(payload.maxBirdCapacity);
    if (!Number.isFinite(cap) || cap <= 0) throw err('Maximum Bird Capacity must be a positive number.');
    doc.maxBirdCapacity = cap;
  }
  const extras = validateShedExtras(payload, doc);
  const member = await BroilerMember.findOne({ _id: doc.memberId, companyId: cId }).lean();
  if (member && member.farmCapacitySqFt > 0) {
    const agg = await BroilerMemberShed.aggregate([
      { $match: { companyId: cId, memberId: doc.memberId, _id: { $ne: doc._id }, status: { $ne: 'Inactive' } } },
      { $group: { _id: null, used: { $sum: '$shedAreaSqFt' } } },
    ]);
    const used = agg[0]?.used || 0;
    if (used + extras.shedAreaSqFt > member.farmCapacitySqFt) {
      throw err(`Total shed capacity (${used + extras.shedAreaSqFt} sq.ft) exceeds member approved farm capacity (${member.farmCapacitySqFt} sq.ft).`, 'VALIDATION_ERROR', 400);
    }
  }
  Object.assign(doc, extras, { updatedBy: userId || null });
  await doc.save();
  return BroilerMemberShed.findById(doc._id).populate('memberId', 'memberCode memberName').populate('villageId', 'villageCode villageName').lean();
}

export async function toggleMemberShedStatus(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerMemberShed.findOne({ _id: toOid(id, 'Shed ID'), companyId: cId });
  if (!doc) throw err('Member Shed not found.', 'NOT_FOUND', 404);
  await assertMemberBranchAccess(req, cId, doc, 'update Member Sheds for');
  doc.status = doc.status === 'Active' ? 'Inactive' : 'Active';
  doc.updatedBy = userId || null;
  await doc.save();
  return doc.toJSON();
}

// 4. Supervisor Mapping (reuses Employee Master)
export async function listSupervisorMappings(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  const branchScope = await readableBranchFilter(req, cId, query.branchId);
  if (branchScope !== undefined) filter.branchId = branchScope;
  const items = await BroilerSupervisorMapping.find(filter)
    .populate('employeeId', 'employeeCode fullName designation')
    .populate('branchId', 'name code')
    .populate('fpoId', 'fpoCode fpoName')
    .populate('villageIds', 'villageCode villageName')
    .populate('memberIds', 'memberCode memberName')
    .sort({ createdAt: -1 })
    .lean();
  return { items, total: items.length };
}

export async function createSupervisorMapping(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const employeeId = toOid(payload.employeeId, 'Employee ID');
  const empOk = await Employee.exists({ _id: employeeId, companyId: cId });
  if (!empOk) throw err('Selected Employee does not belong to this company.', 'VALIDATION_ERROR', 400);
  const bId = toOid(payload.branchId, 'Branch ID');
  const fId = toOid(payload.fpoId, 'FPO ID');
  const [branchOk, fpoOk] = await Promise.all([
    Branch.exists({ _id: bId, company: cId }),
    Fpo.exists({ _id: fId, status: 'active' }),
  ]);
  if (!branchOk) throw err('Selected Branch does not belong to this company.', 'VALIDATION_ERROR', 400);
  if (!fpoOk) throw err('Selected FPO does not exist or is inactive.', 'VALIDATION_ERROR', 400);
  await authorizeNewBranch(req, cId, bId);

  const villageIds = Array.isArray(payload.villageIds) ? payload.villageIds.filter((v) => mongoose.Types.ObjectId.isValid(String(v))) : [];
  const memberIds = Array.isArray(payload.memberIds) ? payload.memberIds.filter((m) => mongoose.Types.ObjectId.isValid(String(m))) : [];
  if (memberIds.length) {
    const members = await BroilerMember.find({ _id: { $in: memberIds }, companyId: cId }).select('branchId').lean();
    if (members.length !== new Set(memberIds.map(String)).size) {
      throw err('One or more selected Members do not belong to this company.', 'VALIDATION_ERROR', 400);
    }
    members.forEach((m) => assertDocumentBranchAccess(req, m.branchId, 'map Members of'));
  }
  const saved = await BroilerSupervisorMapping.create({
    companyId: cId, branchId: bId, fpoId: fId, employeeId,
    villageIds, memberIds, routeName: trimStr(payload.routeName),
    effectiveFrom: parseDate(payload.effectiveFrom) || new Date(),
    effectiveTo: parseDate(payload.effectiveTo),
    status: 'Active', createdBy: userId || null, updatedBy: userId || null,
  });
  return BroilerSupervisorMapping.findById(saved._id)
    .populate('employeeId', 'employeeCode fullName designation')
    .populate('branchId', 'name code')
    .populate('fpoId', 'fpoCode fpoName')
    .lean();
}

export async function toggleSupervisorMappingStatus(companyId, id, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerSupervisorMapping.findOne({ _id: toOid(id, 'Mapping ID'), companyId: cId });
  if (!doc) throw err('Supervisor Mapping not found.', 'NOT_FOUND', 404);
  assertDocumentBranchAccess(req, doc.branchId, 'update Supervisor Mappings for');
  doc.status = doc.status === 'Active' ? 'Inactive' : 'Active';
  doc.updatedBy = userId || null;
  await doc.save();
  return doc.toJSON();
}

// 5. Agreements
export async function listAgreements(companyId, query = {}, req) {
  const cId = toOid(companyId, 'Company ID');
  const filter = { companyId: cId };
  const memberScope = await readableMemberFilter(req, cId, query.branchId);
  if (memberScope) filter.memberId = memberScope;
  const items = await BroilerAgreement.find(filter)
    .populate('memberId', 'memberCode memberName mobile')
    .populate('branchId', 'name code')
    .sort({ createdAt: -1 })
    .lean();
  return { items, total: items.length };
}

export async function createAgreement(companyId, payload = {}, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const memberId = toOid(payload.memberId, 'Member ID');
  const member = await BroilerMember.findOne({ _id: memberId, companyId: cId }).lean();
  if (!member) throw err('Selected Member does not belong to this company.', 'VALIDATION_ERROR', 400);
  assertDocumentBranchAccess(req, member.branchId, 'create Agreements for');
  const startDate = parseDate(payload.startDate);
  const expiryDate = parseDate(payload.expiryDate);
  if (!startDate || !expiryDate) throw err('Start Date and Expiry Date are required.');
  if (expiryDate <= startDate) throw err('Expiry Date must be after Start Date.');

  const saved = await saveWithCodeRetry(
    async (agreementNumber) => new BroilerAgreement({
      companyId: cId, branchId: member.branchId, memberId, agreementNumber,
      startDate, expiryDate, documentUrl: trimStr(payload.documentUrl),
      remarks: trimStr(payload.remarks), renewalStatus: 'Active', approvalStatus: 'Pending',
      createdBy: userId || null, updatedBy: userId || null,
    }).save(),
    () => allocateNextCode({ companyId: cId, branchId: null, ...MASTER_CODE_CONFIG.BroilerAgreement, model: BroilerAgreement })
  );
  return BroilerAgreement.findById(saved._id).populate('memberId', 'memberCode memberName').lean();
}

export async function decideAgreement(companyId, id, action, userId = null, req) {
  const cId = toOid(companyId, 'Company ID');
  const doc = await BroilerAgreement.findOne({ _id: toOid(id, 'Agreement ID'), companyId: cId });
  if (!doc) throw err('Agreement not found.', 'NOT_FOUND', 404);
  await assertMemberBranchAccess(req, cId, doc, 'approve Agreements for');
  if (!['Approved', 'Rejected'].includes(action)) throw err('Action must be Approved or Rejected.');
  doc.approvalStatus = action;
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();
  return doc.toJSON();
}

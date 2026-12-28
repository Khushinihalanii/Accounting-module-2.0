import mongoose from 'mongoose';
import Vendor from '../models/Vendor.js';
import Ledger from '../models/Ledger.js';
import ItemCategory from '../models/ItemCategory.js';
import StockItem from '../models/StockItem.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { lookupBankByIfsc } from './employeeService.js';
import { withLedgerMasterLock } from './ledgerService.js';
import {
  listFreePartyLedgers,
  resolveProfileLedgerChoice,
  savePartyDocument,
  savePartyWithLedger,
} from './partyLedgerService.js';
import {
  BILL_ALLOCATION_METHODS,
  GST_TYPES,
  GST_REQUIRED_TYPES,
  MSME_STATUSES,
} from '../config/erpDropdowns.js';
import { normalizeBillAllocationMethod } from '../config/billAllocation.js';
import {
  validateBankAccountName,
  validateBankAccountNumber,
  validateBankName,
} from '../utils/bankValidation.js';
import { escapeRegex } from '../utils/regex.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const SUPPLIER_CATEGORIES = [
  'Feed Supplier',
  'Medicine & Vaccine Supplier',
  'Chicks / Birds Supplier',
  'Equipment Supplier',
  'Packaging Supplier',
  'Transport / Logistics',
  'Service Provider',
  'Raw Material Supplier',
  'Other',
];

function errWithCode(message, code = 'VALIDATION_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function trimStr(val) {
  return val === undefined || val === null ? '' : String(val).trim();
}

function parseBool(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (low === 'true' || low === 'yes' || low === '1') return true;
    if (low === 'false' || low === 'no' || low === '0') return false;
  }
  return null;
}

function parseDateOrNull(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toIdList(arr) {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr
        .map((x) => (x && typeof x === 'object' ? x._id || x.id : x))
        .filter(Boolean)
        .map((x) => String(x).trim())
    )
  );
}

function isIndia(country) {
  return trimStr(country || 'India').toLowerCase() === 'india';
}

export async function getNextSupplierAccountingCode(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.');
  }
  const result = await previewNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.SupplierAccounting,
    model: Vendor,
  });
  return result.code;
}

export async function allocateNextSupplierAccountingCode(companyId) {
  const result = await allocateNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.SupplierAccounting,
    model: Vendor,
  });
  return result.code;
}

export async function lookupSupplierIFSC(rawIfsc) {
  return lookupBankByIfsc(rawIfsc);
}

export async function getSupplierProfileDropdownData(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.');
  }
  const cId = new mongoose.Types.ObjectId(companyId);

  const [ledgers, stockCategories, stockItems, tdsSections, partyLedgers] = await Promise.all([
    Ledger.find({ company: cId, isActive: { $ne: false } }).select('_id name code').sort({ name: 1 }).lean(),
    ItemCategory.find({ company: cId, status: 'active' }).select('_id name code').sort({ name: 1 }).lean(),
    StockItem.find({ company: cId, status: 'active' }).select('_id name code category').sort({ name: 1 }).lean(),
    TdsConfiguration.find({ company: cId, status: 'active' })
      .select('_id tdsNature ruleName sectionDescription tdsPercentage thresholdAmount')
      .sort({ tdsNature: 1 })
      .lean(),
    listFreePartyLedgers(cId, 'Vendor'),
  ]);

  return {
    ledgers,
    partyLedgers,
    stockCategories,
    stockItems,
    tdsSections,
    supplierCategories: SUPPLIER_CATEGORIES,
    gstTypes: GST_TYPES,
    msmeStatuses: MSME_STATUSES,
    billAllocationMethods: BILL_ALLOCATION_METHODS,
  };
}

/**
 * Shared ERP active supplier dropdown endpoint (searchable by AC Name or AC Code).
 */
export async function getActiveSupplierDropdown(companyId, search = '') {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.');
  }
  const filter = { companyId: new mongoose.Types.ObjectId(companyId), status: 'Active' };
  const s = trimStr(search);
  if (s) {
    const rx = new RegExp(escapeRegex(s), 'i');
    filter.$or = [{ vendorName: rx }, { accountingCode: rx }, { vendorCode: rx }];
  }
  const rows = await Vendor.find(filter)
    .select('_id vendorCode accountingCode vendorName supplierCategory gstin linkedLedgerId billAllocationMethod tdsApplicable tdsSection')
    .sort({ vendorName: 1 })
    .limit(100)
    .lean();

  return rows.map((r) => ({
    _id: String(r._id),
    id: String(r._id),
    vendorCode: r.vendorCode,
    accountingCode: r.accountingCode || r.vendorCode,
    vendorName: r.vendorName,
    supplierCategory: r.supplierCategory || '',
    gstin: r.gstin || '',
    linkedLedgerId: r.linkedLedgerId ? String(r.linkedLedgerId) : null,
    billAllocationMethod: normalizeBillAllocationMethod(r.billAllocationMethod),
    tdsApplicable: Boolean(r.tdsApplicable),
    tdsSection: r.tdsSection || '',
  }));
}

function normalizeSupplierPayload(data = {}, existing = null) {
  const msmeRegistered =
    data.msmeRegistered !== undefined
      ? parseBool(data.msmeRegistered)
      : existing
      ? Boolean(existing.msmeRegistered)
      : null;

  const tdsApplicable =
    data.tdsApplicable !== undefined
      ? parseBool(data.tdsApplicable)
      : existing
      ? Boolean(existing.tdsApplicable)
      : null;

  const mappedLedgerIds =
    data.mappedLedgerIds !== undefined
      ? toIdList(data.mappedLedgerIds)
      : existing?.mappedLedgerIds?.length
      ? toIdList(existing.mappedLedgerIds)
      : data.linkedLedgerId
      ? [String(data.linkedLedgerId)]
      : existing?.linkedLedgerId
      ? [String(existing.linkedLedgerId)]
      : [];

  return {
    accountType: 'Supplier',
    partyRole: 'Supplier',
    supplierCategory:
      data.supplierCategory !== undefined ? trimStr(data.supplierCategory) : trimStr(existing?.supplierCategory),
    vendorName: data.vendorName !== undefined ? trimStr(data.vendorName) : trimStr(existing?.vendorName),
    fatherName: data.fatherName !== undefined ? trimStr(data.fatherName) : trimStr(existing?.fatherName),
    husbandName: data.husbandName !== undefined ? trimStr(data.husbandName) : trimStr(existing?.husbandName),
    dateOfBirth: data.dateOfBirth !== undefined ? parseDateOrNull(data.dateOfBirth) : existing?.dateOfBirth || null,
    pan: data.pan !== undefined ? trimStr(data.pan).toUpperCase() : trimStr(existing?.pan).toUpperCase(),
    aadhaarNumber:
      data.aadhaarNumber !== undefined ? trimStr(data.aadhaarNumber) : trimStr(existing?.aadhaarNumber),
    gstRegistrationType:
      data.gstRegistrationType !== undefined
        ? trimStr(data.gstRegistrationType)
        : trimStr(existing?.gstRegistrationType),
    gstin: data.gstin !== undefined ? trimStr(data.gstin).toUpperCase() : trimStr(existing?.gstin).toUpperCase(),
    msmeRegistered,
    msmeStatus: msmeRegistered
      ? data.msmeStatus !== undefined
        ? trimStr(data.msmeStatus)
        : trimStr(existing?.msmeStatus)
      : 'Not Applicable',
    msmeUdyamNumber: msmeRegistered
      ? data.msmeUdyamNumber !== undefined
        ? trimStr(data.msmeUdyamNumber).toUpperCase()
        : trimStr(existing?.msmeUdyamNumber).toUpperCase()
      : '',
    address: data.address !== undefined ? trimStr(data.address) : trimStr(existing?.address),
    country: data.country !== undefined ? trimStr(data.country) : trimStr(existing?.country || 'India'),
    state: data.state !== undefined ? trimStr(data.state) : trimStr(existing?.state),
    district: data.district !== undefined ? trimStr(data.district) : trimStr(existing?.district || existing?.city),
    pinCode: data.pinCode !== undefined ? trimStr(data.pinCode) : trimStr(existing?.pinCode),
    contactPerson: data.contactPerson !== undefined ? trimStr(data.contactPerson) : trimStr(existing?.contactPerson),
    mobile: data.mobile !== undefined ? trimStr(data.mobile) : trimStr(existing?.mobile),
    email: data.email !== undefined ? trimStr(data.email).toLowerCase() : trimStr(existing?.email).toLowerCase(),
    accountHolderName:
      data.accountHolderName !== undefined ? trimStr(data.accountHolderName) : trimStr(existing?.accountHolderName),
    accountNumber:
      data.accountNumber !== undefined
        ? typeof data.accountNumber === 'number'
          ? data.accountNumber
          : trimStr(data.accountNumber)
        : trimStr(existing?.accountNumber),
    ifscCode: data.ifscCode !== undefined ? trimStr(data.ifscCode).toUpperCase() : trimStr(existing?.ifscCode).toUpperCase(),
    bankName: data.bankName !== undefined ? trimStr(data.bankName) : trimStr(existing?.bankName),
    bankBranch: data.bankBranch !== undefined ? trimStr(data.bankBranch) : trimStr(existing?.bankBranch),
    tdsApplicable,
    tdsSection: tdsApplicable
      ? data.tdsSection !== undefined
        ? trimStr(data.tdsSection)
        : trimStr(existing?.tdsSection)
      : '',
    mappedLedgerIds,
    mappedStockCategoryIds:
      data.mappedStockCategoryIds !== undefined
        ? toIdList(data.mappedStockCategoryIds)
        : toIdList(existing?.mappedStockCategoryIds),
    mappedStockItemIds:
      data.mappedStockItemIds !== undefined
        ? toIdList(data.mappedStockItemIds)
        : toIdList(existing?.mappedStockItemIds),
    billAllocationMethod:
      data.billAllocationMethod !== undefined
        ? normalizeBillAllocationMethod(data.billAllocationMethod)
        : normalizeBillAllocationMethod(existing?.billAllocationMethod),
  };
}

async function validateSupplierFields(companyId, fields) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const errors = {};

  // Step 1
  if (!fields.supplierCategory) errors.supplierCategory = 'Supplier Category is required.';
  if (!fields.vendorName) errors.vendorName = 'AC Name is required.';
  if (!fields.pan) errors.pan = 'PAN Number is required.';
  else if (!PAN_REGEX.test(fields.pan)) errors.pan = 'PAN must follow 10-character format (e.g., ABCDE1234F).';
  if (fields.aadhaarNumber && !AADHAAR_REGEX.test(fields.aadhaarNumber)) {
    errors.aadhaarNumber = 'Aadhaar Number must be 12 numeric digits.';
  }

  // Step 2
  if (!fields.gstRegistrationType || !GST_TYPES.includes(fields.gstRegistrationType)) {
    errors.gstRegistrationType = 'Select a valid GST Type.';
  }
  if (GST_REQUIRED_TYPES.has(fields.gstRegistrationType)) {
    if (!fields.gstin) errors.gstin = 'GST Number is required for the selected GST Type.';
    else if (!GSTIN_REGEX.test(fields.gstin)) errors.gstin = 'GST Number must follow 15-character GSTIN format.';
  } else if (fields.gstin && !GSTIN_REGEX.test(fields.gstin)) {
    errors.gstin = 'GST Number must follow 15-character GSTIN format.';
  }

  if (fields.msmeRegistered === null || typeof fields.msmeRegistered !== 'boolean') {
    errors.msmeRegistered = 'MSME Registered (Yes/No) is required.';
  } else if (fields.msmeRegistered) {
    if (!fields.msmeStatus || !MSME_STATUSES.includes(fields.msmeStatus)) {
      errors.msmeStatus = 'MSME Status (Micro / Small / Medium) is required.';
    }
    if (!fields.msmeUdyamNumber) {
      errors.msmeUdyamNumber = 'MSME Udyam Number is required when MSME Registered is Yes.';
    }
  }

  // Step 3
  if (!fields.address) errors.address = 'Address is required.';
  if (!fields.country) errors.country = 'Country is required.';
  if (!fields.state) errors.state = 'State Name is required.';
  if (!fields.district) errors.district = 'District is required.';
  if (!fields.pinCode) errors.pinCode = 'PIN Code is required.';
  else if (isIndia(fields.country) && !INDIAN_PIN_REGEX.test(fields.pinCode)) {
    errors.pinCode = 'PIN Code must be a valid 6-digit Indian PIN code.';
  }

  // Step 4
  if (!fields.mobile) errors.mobile = 'Mobile Number is required.';
  else if (!MOBILE_REGEX.test(fields.mobile)) errors.mobile = 'Mobile Number must be a valid 10-digit Indian number.';
  if (fields.email && !EMAIL_REGEX.test(fields.email)) errors.email = 'Invalid Email ID format.';

  // Step 5 – strict bank validation (preserve accountNumber as string, never coerce or strip)
  const bankHolderErr = validateBankAccountName(fields.accountHolderName, { required: true });
  if (bankHolderErr) errors.accountHolderName = bankHolderErr;
  const bankNumberErr = validateBankAccountNumber(fields.accountNumber, { required: true });
  if (bankNumberErr) errors.accountNumber = bankNumberErr;
  const bankNameErr = validateBankName(fields.bankName, { required: false });
  if (bankNameErr) errors.bankName = bankNameErr;
  if (!fields.ifscCode) errors.ifscCode = 'Bank IFSC is required.';
  else if (!IFSC_REGEX.test(fields.ifscCode)) errors.ifscCode = 'Bank IFSC must follow 11-character format.';

  // Step 6
  if (fields.tdsApplicable === null || typeof fields.tdsApplicable !== 'boolean') {
    errors.tdsApplicable = 'TDS Applicable (Yes/No) is required.';
  } else if (fields.tdsApplicable) {
    if (!fields.tdsSection) {
      errors.tdsSection = 'TDS Under Section is required when TDS Applicable is Yes.';
    } else {
      const tdsOk = await TdsConfiguration.exists({
        company: cId,
        tdsNature: fields.tdsSection,
        status: 'active',
      });
      if (!tdsOk) {
        errors.tdsSection = `Selected TDS Section "${fields.tdsSection}" is not active for this company.`;
      }
    }
  }

  if (!fields.mappedLedgerIds.length) {
    errors.mappedLedgerIds = 'Select at least one General Ledger.';
  } else if (fields.mappedLedgerIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    errors.mappedLedgerIds = 'Invalid General Ledger reference.';
  } else {
    const cnt = await Ledger.countDocuments({ _id: { $in: fields.mappedLedgerIds }, company: cId });
    if (cnt !== fields.mappedLedgerIds.length) {
      errors.mappedLedgerIds = 'Selected General Ledger(s) must belong to this company.';
    }
  }

  if (!fields.mappedStockCategoryIds.length) {
    errors.mappedStockCategoryIds = 'Select at least one Stock Category.';
  } else if (fields.mappedStockCategoryIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    errors.mappedStockCategoryIds = 'Invalid Stock Category reference.';
  } else {
    const cnt = await ItemCategory.countDocuments({ _id: { $in: fields.mappedStockCategoryIds }, company: cId });
    if (cnt !== fields.mappedStockCategoryIds.length) {
      errors.mappedStockCategoryIds = 'Selected Stock Category(ies) must belong to this company.';
    }
  }

  if (!fields.mappedStockItemIds.length) {
    errors.mappedStockItemIds = 'Select at least one Stock Item.';
  } else if (fields.mappedStockItemIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    errors.mappedStockItemIds = 'Invalid Stock Item reference.';
  } else {
    const items = await StockItem.find({ _id: { $in: fields.mappedStockItemIds }, company: cId })
      .select('_id category')
      .lean();
    if (items.length !== fields.mappedStockItemIds.length) {
      errors.mappedStockItemIds = 'Selected Stock Item(s) must belong to this company.';
    } else if (!errors.mappedStockCategoryIds) {
      const allowedCats = new Set(fields.mappedStockCategoryIds);
      if (items.some((it) => !it.category || !allowedCats.has(String(it.category)))) {
        errors.mappedStockItemIds = 'Every selected Stock Item must belong to the selected Stock Categories.';
      }
    }
  }

  if (!fields.billAllocationMethod || !BILL_ALLOCATION_METHODS.includes(fields.billAllocationMethod)) {
    errors.billAllocationMethod = `Bill Allocation Method must be one of: ${BILL_ALLOCATION_METHODS.join(', ')}.`;
  }

  if (Object.keys(errors).length) {
    throw errWithCode(Object.values(errors)[0], 'VALIDATION_ERROR', 400, { fieldErrors: errors });
  }
}

async function assertNoDuplicatePan(companyId, pan, excludeId = null) {
  if (!pan) return;
  const query = { companyId: new mongoose.Types.ObjectId(companyId), pan };
  if (excludeId) query._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
  if (await Vendor.exists(query)) {
    throw errWithCode('A Supplier Profile with this PAN already exists in this company.', 'DUPLICATE_SUPPLIER_PAN', 409, {
      fieldErrors: { pan: 'PAN is already registered for another supplier.' },
    });
  }
}

export async function createSupplierProfile(companyId, payload, userId = null) {
  return withLedgerMasterLock(companyId, () => createSupplierProfileLocked(companyId, payload, userId));
}

async function createSupplierProfileLocked(companyId, payload, userId) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const fields = normalizeSupplierPayload(payload, null);
  await validateSupplierFields(cId, fields);
  await assertNoDuplicatePan(cId, fields.pan);
  const requestedLedgerId = await resolveProfileLedgerChoice(cId, 'Vendor', payload.linkedLedgerId, fields);

  try {
    const saved = await saveWithCodeRetry(
      async (assignedVendorCode) => {
        const accountingCode = await allocateNextSupplierAccountingCode(cId);
        const record = {
          companyId: cId,
          vendorCode: assignedVendorCode,
          accountingCode,
          ...fields,
          city: fields.district,
          msmeType: fields.msmeRegistered ? fields.msmeStatus : 'Not Applicable',
          status: 'Active',
          createdBy: userId || null,
          updatedBy: userId || null,
        };
        const result = await savePartyWithLedger(cId, 'Vendor', {
          party: new Vendor(record).toObject(),
          requestedLedgerId,
          isNew: true,
          userId,
          save: ({ session, link }) => new Vendor({ ...record, ...link }).save(session ? { session } : undefined),
        });
        return result.saved;
      },
      () =>
        allocateNextCode({
          companyId: cId,
          branchId: null,
          ...MASTER_CODE_CONFIG.Party,
          model: Vendor,
        })
    );
    return getSupplierProfileById(companyId, saved._id);
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.pan) {
      throw errWithCode('A Supplier Profile with this PAN already exists in this company.', 'DUPLICATE_SUPPLIER_PAN', 409);
    }
    if (err?.code === 11000 && err?.keyPattern?.accountingCode) {
      throw errWithCode('Duplicate AC Code detected. Please retry.', 'DUPLICATE_ACCOUNTING_CODE', 409);
    }
    throw err;
  }
}

export async function getSupplierProfileById(companyId, id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) throw errWithCode('Invalid Supplier ID.', 'INVALID_ID', 400);
  const doc = await Vendor.findOne({ _id: id, companyId: new mongoose.Types.ObjectId(companyId) })
    .populate('linkedLedgerId', 'name code accountType')
    .populate('mappedLedgerIds', 'name code')
    .populate('mappedStockCategoryIds', 'name code')
    .populate('mappedStockItemIds', 'name code category')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');
  if (!doc) throw errWithCode('Supplier Profile not found.', 'NOT_FOUND', 404);
  return doc;
}

export async function listSupplierProfiles(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };
  if (query.status === 'Active' || query.status === 'Inactive') filter.status = query.status;
  if (query.supplierCategory) filter.supplierCategory = query.supplierCategory;
  if (query.gstRegistrationType) filter.gstRegistrationType = query.gstRegistrationType;
  if (query.search && trimStr(query.search)) {
    const rx = new RegExp(escapeRegex(trimStr(query.search)), 'i');
    filter.$or = [{ vendorName: rx }, { accountingCode: rx }, { vendorCode: rx }, { pan: rx }, { mobile: rx }];
  }
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [suppliers, total, activeCount, inactiveCount] = await Promise.all([
    Vendor.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('linkedLedgerId', 'name code')
      .then((docs) => docs.map((d) => d.toJSON())),
    Vendor.countDocuments(filter),
    Vendor.countDocuments({ companyId: cId, status: 'Active' }),
    Vendor.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    suppliers,
    summary: { total: activeCount + inactiveCount, activeCount, inactiveCount },
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function updateSupplierProfile(companyId, id, payload, userId = null) {
  return withLedgerMasterLock(companyId, () => updateSupplierProfileLocked(companyId, id, payload, userId));
}

async function updateSupplierProfileLocked(companyId, id, payload, userId) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) throw errWithCode('Invalid Supplier ID.', 'INVALID_ID', 400);
  const cId = new mongoose.Types.ObjectId(companyId);
  const existing = await Vendor.findOne({ _id: id, companyId: cId });
  if (!existing) throw errWithCode('Supplier Profile not found.', 'NOT_FOUND', 404);

  if (payload.vendorCode !== undefined) assertCodeImmutable(existing.vendorCode, payload.vendorCode, 'Vendor Code');
  if (payload.accountingCode !== undefined && existing.accountingCode) {
    assertCodeImmutable(existing.accountingCode, payload.accountingCode, 'AC Code');
  }

  const fields = normalizeSupplierPayload(payload, existing);
  await validateSupplierFields(cId, fields);
  await assertNoDuplicatePan(cId, fields.pan, existing._id);
  const requestedLedgerId = await resolveProfileLedgerChoice(cId, 'Vendor', payload.linkedLedgerId, {
    mappedLedgerIds: fields.mappedLedgerIds,
    existing,
  });

  if (!existing.accountingCode) {
    existing.accountingCode = await allocateNextSupplierAccountingCode(cId);
  }

  Object.assign(existing, {
    ...fields,
    city: fields.district,
    msmeType: fields.msmeRegistered ? fields.msmeStatus : 'Not Applicable',
    updatedBy: userId || existing.updatedBy,
  });

  try {
    await savePartyDocument(cId, 'Vendor', existing, { requestedLedgerId, userId });
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.pan) {
      throw errWithCode('A Supplier Profile with this PAN already exists in this company.', 'DUPLICATE_SUPPLIER_PAN', 409);
    }
    throw err;
  }

  return getSupplierProfileById(companyId, existing._id);
}

export async function toggleSupplierProfileStatus(companyId, id, userId = null) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) throw errWithCode('Invalid Supplier ID.', 'INVALID_ID', 400);
  return withLedgerMasterLock(companyId, async () => {
    const existing = await Vendor.findOne({ _id: id, companyId: new mongoose.Types.ObjectId(companyId) });
    if (!existing) throw errWithCode('Supplier Profile not found.', 'NOT_FOUND', 404);
    existing.status = existing.status === 'Active' ? 'Inactive' : 'Active';
    existing.updatedBy = userId || existing.updatedBy;
    await savePartyDocument(existing.companyId, 'Vendor', existing, { userId });
    return getSupplierProfileById(companyId, existing._id);
  });
}

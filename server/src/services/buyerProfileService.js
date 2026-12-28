import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Fpo from '../models/Fpo.js';
import Ledger from '../models/Ledger.js';
import ItemCategory from '../models/ItemCategory.js';
import StockItem from '../models/StockItem.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import Branch from '../models/Branch.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { allocateNextCustomerCode } from './partySyncService.js';
import { withLedgerMasterLock } from './ledgerService.js';
import {
  deletePartyKeepLedger,
  listFreePartyLedgers,
  resolveProfileLedgerChoice,
  savePartyDocument,
  savePartyWithLedger,
} from './partyLedgerService.js';
import { lookupBankByIfsc } from './employeeService.js';
import { BILL_ALLOCATION_METHODS } from '../config/erpDropdowns.js';
import { normalizeBillAllocationMethod } from '../config/billAllocation.js';
import { escapeRegex } from '../utils/regex.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const MAPPING_TYPES = ['Trader', 'FPO', 'Both', 'Independent'];
const CHEQUE_STATUSES = ['Held', 'Deposited', 'Cleared', 'Returned', 'Cancelled'];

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

function toIdStrings(arr) {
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

export async function getNextBuyerAccountingCode(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  const result = await previewNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.CustomerAccounting,
    model: Customer,
  });
  return result.code;
}

export async function allocateNextBuyerAccountingCode(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  const result = await allocateNextCode({
    companyId: new mongoose.Types.ObjectId(companyId),
    branchId: null,
    ...MASTER_CODE_CONFIG.CustomerAccounting,
    model: Customer,
  });
  return result.code;
}

export async function lookupBuyerIFSC(rawIfsc) {
  return lookupBankByIfsc(rawIfsc);
}

export async function getBuyerProfileDropdownData(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);

  const [fpos, ledgers, stockCategories, stockItems, tdsSections, mainBuyers, branches, partyLedgers] = await Promise.all([
    Fpo.find({ status: 'active' }).select('_id fpoCode fpoName status').sort({ fpoCode: 1 }).lean(),
    Ledger.find({ company: cId, isActive: { $ne: false } }).select('_id name code').sort({ name: 1 }).lean(),
    ItemCategory.find({ company: cId, status: 'active' }).select('_id name code').sort({ name: 1 }).lean(),
    StockItem.find({ company: cId, status: 'active' }).select('_id name code category').sort({ name: 1 }).lean(),
    TdsConfiguration.find({ company: cId, status: 'active' })
      .select('_id tdsNature ruleName sectionDescription tdsPercentage thresholdAmount')
      .sort({ tdsNature: 1 })
      .lean(),
    Customer.find({ companyId: cId, isMainBuyer: true, status: 'Active' })
      .select('_id customerCode customerName accountingCode')
      .sort({ customerName: 1 })
      .lean(),
    Branch.find({ companyId: cId }).select('_id name code').sort({ name: 1 }).lean(),
    listFreePartyLedgers(cId, 'Customer'),
  ]);

  return {
    fpos,
    ledgers,
    partyLedgers,
    stockCategories,
    stockItems,
    tdsSections,
    // Separate TCS master does not exist yet in the ERP; surface available company tax sections without assuming all TDS rows are TCS
    tcsConfigAvailable: false,
    mainBuyers,
    branches,
    mappingTypes: MAPPING_TYPES,
    billAllocationMethods: BILL_ALLOCATION_METHODS,
    chequeStatuses: CHEQUE_STATUSES,
  };
}

function normalizeBuyerPayload(data = {}, existing = null) {
  const isMainBuyer =
    data.isMainBuyer !== undefined ? Boolean(data.isMainBuyer) : Boolean(existing?.isMainBuyer);
  const mainBuyerId =
    data.mainBuyerId !== undefined
      ? data.mainBuyerId || null
      : existing?.mainBuyerId
      ? String(existing.mainBuyerId)
      : null;

  const creditLimitProvided =
    data.creditLimitProvided !== undefined
      ? parseBool(data.creditLimitProvided)
      : existing
      ? Boolean(existing.creditLimitProvided)
      : null;

  const agreementSigned =
    data.agreementSigned !== undefined
      ? parseBool(data.agreementSigned)
      : existing
      ? Boolean(existing.agreementSigned)
      : null;

  const securityChequeCollected =
    data.securityChequeCollected !== undefined
      ? parseBool(data.securityChequeCollected)
      : existing
      ? Boolean(existing.securityChequeCollected)
      : null;

  const tdsApplicable =
    data.tdsApplicable !== undefined
      ? parseBool(data.tdsApplicable)
      : existing
      ? Boolean(existing.tdsApplicable)
      : null;

  const tcsApplicable =
    data.tcsApplicable !== undefined
      ? parseBool(data.tcsApplicable)
      : existing
      ? Boolean(existing.tcsApplicable)
      : null;

  const rawCheques =
    data.securityCheques !== undefined
      ? Array.isArray(data.securityCheques)
        ? data.securityCheques
        : []
      : existing?.securityCheques || [];

  const securityCheques = rawCheques.map((c) => ({
    chequeNumber: trimStr(c.chequeNumber),
    bankName: trimStr(c.bankName),
    branch: trimStr(c.branch),
    chequeDate: parseDateOrNull(c.chequeDate),
    amount: c.amount !== undefined && c.amount !== '' ? Number(c.amount) : 0,
    status: CHEQUE_STATUSES.includes(trimStr(c.status)) ? trimStr(c.status) : 'Held',
  }));

  const mappedLedgerIds =
    data.mappedLedgerIds !== undefined
      ? toIdStrings(data.mappedLedgerIds)
      : existing?.mappedLedgerIds?.length
      ? toIdStrings(existing.mappedLedgerIds)
      : data.linkedLedgerId
      ? [String(data.linkedLedgerId)]
      : existing?.linkedLedgerId
      ? [String(existing.linkedLedgerId)]
      : [];

  return {
    branchId: data.branchId !== undefined ? data.branchId || null : existing?.branchId || null,
    accountType: 'Buyer',
    accountSubType:
      data.accountSubType !== undefined
        ? trimStr(data.accountSubType)
        : trimStr(existing?.accountSubType || existing?.customerType),
    customerType:
      data.customerType !== undefined
        ? trimStr(data.customerType)
        : existing?.customerType || 'Regular',
    isMainBuyer,
    mainBuyerId: isMainBuyer ? null : mainBuyerId,
    subBuyerType:
      data.subBuyerType !== undefined ? trimStr(data.subBuyerType) || 'None' : existing?.subBuyerType || 'None',
    mappingType:
      data.mappingType !== undefined ? trimStr(data.mappingType) : trimStr(existing?.mappingType),
    mappedFpoIds:
      data.mappedFpoIds !== undefined ? toIdStrings(data.mappedFpoIds) : toIdStrings(existing?.mappedFpoIds),
    customerName:
      data.customerName !== undefined ? trimStr(data.customerName) : trimStr(existing?.customerName),
    legalName: data.legalName !== undefined ? trimStr(data.legalName) : trimStr(existing?.legalName),
    fatherName: data.fatherName !== undefined ? trimStr(data.fatherName) : trimStr(existing?.fatherName),
    husbandName: data.husbandName !== undefined ? trimStr(data.husbandName) : trimStr(existing?.husbandName),
    dateOfBirth:
      data.dateOfBirth !== undefined ? parseDateOrNull(data.dateOfBirth) : existing?.dateOfBirth || null,
    pan: data.pan !== undefined ? trimStr(data.pan).toUpperCase() : trimStr(existing?.pan).toUpperCase(),
    aadhaarNumber:
      data.aadhaarNumber !== undefined ? trimStr(data.aadhaarNumber) : trimStr(existing?.aadhaarNumber),
    gstin: data.gstin !== undefined ? trimStr(data.gstin).toUpperCase() : trimStr(existing?.gstin).toUpperCase(),
    gstRegistrationType:
      data.gstRegistrationType !== undefined
        ? trimStr(data.gstRegistrationType)
        : existing?.gstRegistrationType || 'Unregistered',
    address: data.address !== undefined ? trimStr(data.address) : trimStr(existing?.address),
    country: data.country !== undefined ? trimStr(data.country) : trimStr(existing?.country || 'India'),
    state: data.state !== undefined ? trimStr(data.state) : trimStr(existing?.state),
    district:
      data.district !== undefined ? trimStr(data.district) : trimStr(existing?.district || existing?.city),
    pinCode: data.pinCode !== undefined ? trimStr(data.pinCode) : trimStr(existing?.pinCode),
    contactPerson:
      data.contactPerson !== undefined ? trimStr(data.contactPerson) : trimStr(existing?.contactPerson),
    mobile: data.mobile !== undefined ? trimStr(data.mobile) : trimStr(existing?.mobile),
    email: data.email !== undefined ? trimStr(data.email).toLowerCase() : trimStr(existing?.email).toLowerCase(),
    accountHolderName:
      data.accountHolderName !== undefined
        ? trimStr(data.accountHolderName)
        : trimStr(existing?.accountHolderName),
    accountNumber:
      data.accountNumber !== undefined ? trimStr(data.accountNumber) : trimStr(existing?.accountNumber),
    ifscCode:
      data.ifscCode !== undefined ? trimStr(data.ifscCode).toUpperCase() : trimStr(existing?.ifscCode).toUpperCase(),
    bankName: data.bankName !== undefined ? trimStr(data.bankName) : trimStr(existing?.bankName),
    bankBranch: data.bankBranch !== undefined ? trimStr(data.bankBranch) : trimStr(existing?.bankBranch),
    creditLimitProvided,
    creditLimit:
      data.creditLimit !== undefined && data.creditLimit !== ''
        ? Number(data.creditLimit)
        : existing?.creditLimit ?? 0,
    creditLimitSection:
      data.creditLimitSection !== undefined
        ? trimStr(data.creditLimitSection)
        : trimStr(existing?.creditLimitSection),
    avgDailyListingKg:
      data.avgDailyListingKg !== undefined && data.avgDailyListingKg !== ''
        ? Number(data.avgDailyListingKg)
        : existing?.avgDailyListingKg ?? 0,
    avgDailyTurnover:
      data.avgDailyTurnover !== undefined && data.avgDailyTurnover !== ''
        ? Number(data.avgDailyTurnover)
        : existing?.avgDailyTurnover ?? 0,
    agreementSigned,
    agreementDate:
      data.agreementDate !== undefined ? parseDateOrNull(data.agreementDate) : existing?.agreementDate || null,
    agreementPeriodMonths:
      data.agreementPeriodMonths === null
        ? null
        : data.agreementPeriodMonths !== undefined && data.agreementPeriodMonths !== ''
        ? Number(data.agreementPeriodMonths)
        : existing?.agreementPeriodMonths ?? null,
    securityChequeCollected,
    securityCheques,
    tdsApplicable,
    tcsApplicable,
    tdsSection: data.tdsSection !== undefined ? trimStr(data.tdsSection) : trimStr(existing?.tdsSection),
    tcsSection: data.tcsSection !== undefined ? trimStr(data.tcsSection) : trimStr(existing?.tcsSection),
    mappedLedgerIds,
    mappedStockCategoryIds:
      data.mappedStockCategoryIds !== undefined
        ? toIdStrings(data.mappedStockCategoryIds)
        : toIdStrings(existing?.mappedStockCategoryIds),
    mappedStockItemIds:
      data.mappedStockItemIds !== undefined
        ? toIdStrings(data.mappedStockItemIds)
        : toIdStrings(existing?.mappedStockItemIds),
    billAllocationMethod:
      data.billAllocationMethod !== undefined
        ? normalizeBillAllocationMethod(data.billAllocationMethod)
        : normalizeBillAllocationMethod(existing?.billAllocationMethod),
    remarks: data.remarks !== undefined ? trimStr(data.remarks) : trimStr(existing?.remarks),
  };
}

async function validateBuyerProfileFields(companyId, fields) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const errors = {};

  // A. Basic Account Details
  if (!fields.accountSubType) errors.accountSubType = 'Account Sub Type is required.';
  if (!fields.mappingType || !MAPPING_TYPES.includes(fields.mappingType)) {
    errors.mappingType = `Trader / FPO Mapping Type must be one of: ${MAPPING_TYPES.join(', ')}.`;
  }
  if (!fields.customerName) errors.customerName = 'Accounting Name (AC Name) is required.';

  if (fields.mappingType === 'FPO' || fields.mappingType === 'Both') {
    if (!fields.mappedFpoIds.length) {
      errors.mappedFpoIds = 'Select at least one FPO when mapping type is FPO or Both.';
    } else {
      const invalidFpo = fields.mappedFpoIds.some((id) => !mongoose.Types.ObjectId.isValid(id));
      if (invalidFpo) {
        errors.mappedFpoIds = 'One or more mapped FPO IDs are invalid.';
      } else {
        const count = await Fpo.countDocuments({ _id: { $in: fields.mappedFpoIds } });
        if (count !== fields.mappedFpoIds.length) {
          errors.mappedFpoIds = 'One or more mapped FPO records do not exist.';
        }
      }
    }
  }

  // B. Personal Details
  if (!fields.pan) {
    errors.pan = 'PAN Number is required.';
  } else if (!PAN_REGEX.test(fields.pan)) {
    errors.pan = 'PAN Number must follow the 10-character format (e.g., ABCDE1234F).';
  }
  if (fields.aadhaarNumber && !AADHAAR_REGEX.test(fields.aadhaarNumber)) {
    errors.aadhaarNumber = 'Aadhaar Number must be 12 numeric digits.';
  }
  if (fields.gstin && !GSTIN_REGEX.test(fields.gstin)) {
    errors.gstin = 'GST Number must follow the 15-character GSTIN format.';
  }

  // C. Address Details
  if (!fields.address) errors.address = 'Address is required.';
  if (!fields.country) errors.country = 'Country is required.';
  if (!fields.state) errors.state = 'State is required.';
  if (!fields.district) errors.district = 'District is required.';
  if (!fields.pinCode) {
    errors.pinCode = 'PIN Code is required.';
  } else if (isIndia(fields.country) && !INDIAN_PIN_REGEX.test(fields.pinCode)) {
    errors.pinCode = 'PIN Code must be a valid 6-digit Indian PIN code.';
  }

  // D. Contact Details
  if (!fields.contactPerson) errors.contactPerson = 'Contact Person Name is required.';
  if (!fields.mobile) {
    errors.mobile = 'Mobile Number is required.';
  } else if (!MOBILE_REGEX.test(fields.mobile)) {
    errors.mobile = 'Mobile Number must be a valid 10-digit Indian phone number starting with 6-9.';
  }
  if (fields.email && !EMAIL_REGEX.test(fields.email)) {
    errors.email = 'Invalid Email ID format.';
  }

  // E. Bank Details
  if (!fields.accountHolderName) errors.accountHolderName = 'Bank Account Name is required.';
  if (!fields.accountNumber) errors.accountNumber = 'Bank Account Number is required.';
  if (!fields.ifscCode) {
    errors.ifscCode = 'Bank IFSC Code is required.';
  } else if (!IFSC_REGEX.test(fields.ifscCode)) {
    errors.ifscCode = 'Bank IFSC Code must follow the 11-character format (e.g., SBIN0001234).';
  }

  // F. Credit Limit
  if (fields.creditLimitProvided === null || typeof fields.creditLimitProvided !== 'boolean') {
    errors.creditLimitProvided = 'Credit Limit Provide (Yes/No) is required.';
  } else if (fields.creditLimitProvided) {
    if (Number.isNaN(fields.creditLimit) || fields.creditLimit < 0) {
      errors.creditLimit = 'Current Limit Amount must be a non-negative number.';
    }
  }

  // G. Business Details
  if (Number.isNaN(fields.avgDailyListingKg) || fields.avgDailyListingKg < 0) {
    errors.avgDailyListingKg = 'Average Daily Listing (KG) cannot be negative.';
  }
  if (Number.isNaN(fields.avgDailyTurnover) || fields.avgDailyTurnover < 0) {
    errors.avgDailyTurnover = 'Average Daily Turnover cannot be negative.';
  }

  // H. Buyer Agreement
  if (fields.agreementSigned === null || typeof fields.agreementSigned !== 'boolean') {
    errors.agreementSigned = 'Buyer Agreement Signed (Yes/No) is required.';
  } else if (fields.agreementSigned) {
    if (!fields.agreementDate) errors.agreementDate = 'Agreement Date is required when agreement is signed.';
    if (!fields.agreementPeriodMonths || fields.agreementPeriodMonths <= 0) {
      errors.agreementPeriodMonths = 'Agreement Period (Months) must be a positive number.';
    }
  }

  // I. Security Cheque
  if (fields.securityChequeCollected === null || typeof fields.securityChequeCollected !== 'boolean') {
    errors.securityChequeCollected = 'Security Cheque Collect (Yes/No) is required.';
  } else if (fields.securityChequeCollected) {
    if (!fields.securityCheques.length) {
      errors.securityCheques = 'Add at least one Security Cheque detail row when collected is Yes.';
    } else {
      for (let i = 0; i < fields.securityCheques.length; i++) {
        const ch = fields.securityCheques[i];
        if (!ch.chequeNumber || !ch.bankName || !ch.chequeDate || ch.amount < 0) {
          errors.securityCheques = `Security Cheque row ${i + 1} requires cheque number, bank name, date, and non-negative amount.`;
          break;
        }
      }
    }
  }

  // J. TDS / TCS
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
        errors.tdsSection = `Selected TDS Section "${fields.tdsSection}" is not an active TDS configuration for this company.`;
      }
    }
  }

  if (fields.tcsApplicable === null || typeof fields.tcsApplicable !== 'boolean') {
    errors.tcsApplicable = 'TCS Applicable (Yes/No) is required.';
  } else if (fields.tcsApplicable) {
    if (!fields.tcsSection) {
      errors.tcsSection = 'TCS Under Section is required when TCS Applicable is Yes.';
    }
  }

  // K. Profile Mapping (Company Ownership + Category/Item consistency)
  if (!fields.mappedLedgerIds.length) {
    errors.mappedLedgerIds = 'Select at least one mapped Ledger / Channel.';
  } else if (fields.mappedLedgerIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    errors.mappedLedgerIds = 'One or more mapped Ledger IDs are invalid.';
  } else {
    const ledgerCount = await Ledger.countDocuments({
      _id: { $in: fields.mappedLedgerIds },
      company: cId,
    });
    if (ledgerCount !== fields.mappedLedgerIds.length) {
      errors.mappedLedgerIds = 'One or more mapped Ledgers do not belong to this company.';
    }
  }

  if (!fields.mappedStockCategoryIds.length) {
    errors.mappedStockCategoryIds = 'Select at least one Stock Category.';
  } else if (fields.mappedStockCategoryIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    errors.mappedStockCategoryIds = 'One or more Stock Category IDs are invalid.';
  } else {
    const catCount = await ItemCategory.countDocuments({
      _id: { $in: fields.mappedStockCategoryIds },
      company: cId,
    });
    if (catCount !== fields.mappedStockCategoryIds.length) {
      errors.mappedStockCategoryIds = 'One or more Stock Categories do not belong to this company.';
    }
  }

  if (!fields.mappedStockItemIds.length) {
    errors.mappedStockItemIds = 'Select at least one Stock Item.';
  } else if (fields.mappedStockItemIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    errors.mappedStockItemIds = 'One or more Stock Item IDs are invalid.';
  } else {
    const items = await StockItem.find({
      _id: { $in: fields.mappedStockItemIds },
      company: cId,
    })
      .select('_id category')
      .lean();
    if (items.length !== fields.mappedStockItemIds.length) {
      errors.mappedStockItemIds = 'One or more Stock Items do not belong to this company.';
    } else if (!errors.mappedStockCategoryIds) {
      const allowedCats = new Set(fields.mappedStockCategoryIds);
      const mismatch = items.some((it) => !it.category || !allowedCats.has(String(it.category)));
      if (mismatch) {
        errors.mappedStockItemIds = 'Every selected Stock Item must belong to one of the selected Stock Categories.';
      }
    }
  }

  // L. Bill Allocation Method
  if (!fields.billAllocationMethod || !BILL_ALLOCATION_METHODS.includes(fields.billAllocationMethod)) {
    errors.billAllocationMethod = `Bill Allocation Method must be one of: ${BILL_ALLOCATION_METHODS.join(', ')}.`;
  }

  if (Object.keys(errors).length > 0) {
    throw errWithCode(Object.values(errors)[0], 'VALIDATION_ERROR', 400, { fieldErrors: errors });
  }
}

async function assertNoDuplicatePan(companyId, pan, excludeId = null) {
  if (!pan) return;
  const query = { companyId: new mongoose.Types.ObjectId(companyId), pan };
  if (excludeId) query._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
  const exists = await Customer.exists(query);
  if (exists) {
    throw errWithCode(
      'A Buyer Profile with this PAN Number already exists in this company.',
      'DUPLICATE_BUYER_PAN',
      409,
      { fieldErrors: { pan: 'PAN Number is already registered for another buyer.' } }
    );
  }
}

export async function createBuyerProfile(companyId, payload, userId = null) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  return withLedgerMasterLock(companyId, () => createBuyerProfileLocked(companyId, payload, userId));
}

async function createBuyerProfileLocked(companyId, payload, userId) {
  const cId = new mongoose.Types.ObjectId(companyId);

  const fields = normalizeBuyerPayload(payload, null);
  await validateBuyerProfileFields(cId, fields);
  await assertNoDuplicatePan(cId, fields.pan, null);
  const requestedLedgerId = await resolveProfileLedgerChoice(cId, 'Customer', payload.linkedLedgerId, fields);

  try {
    const saved = await saveWithCodeRetry(
      async (assignedCustomerCode) => {
        const accountingCode = await allocateNextBuyerAccountingCode(cId);
        const record = {
          companyId: cId,
          customerCode: assignedCustomerCode,
          accountingCode,
          ...fields,
          city: fields.district,
          // Never trust frontend-supplied approval status/approver
          creditLimitApprovalStatus: fields.creditLimitProvided ? 'Pending' : 'Not Required',
          creditLimitApprovedBy: null,
          status: 'Active',
          createdBy: userId || null,
          updatedBy: userId || null,
        };
        const result = await savePartyWithLedger(cId, 'Customer', {
          party: new Customer(record).toObject(),
          requestedLedgerId,
          isNew: true,
          userId,
          save: ({ session, link }) => new Customer({ ...record, ...link }).save(session ? { session } : undefined),
        });
        return result.saved;
      },
      async () => {
        const allocated = await allocateNextCustomerCode(cId);
        return typeof allocated === 'string' ? { code: allocated } : allocated;
      }
    );
    return getBuyerProfileById(companyId, saved._id);
  } catch (err) {
    if (err?.code === 11000) {
      if (err?.keyPattern?.pan) {
        throw errWithCode('A Buyer Profile with this PAN Number already exists in this company.', 'DUPLICATE_BUYER_PAN', 409);
      }
      if (err?.keyPattern?.accountingCode) {
        throw errWithCode('Duplicate Accounting Code detected. Please retry.', 'DUPLICATE_ACCOUNTING_CODE', 409);
      }
    }
    throw err;
  }
}

export async function getBuyerProfileById(companyId, id) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw errWithCode('Invalid Buyer Profile ID.', 'INVALID_ID', 400);
  }
  const doc = await Customer.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  })
    .populate('branchId', 'name code')
    .populate('mainBuyerId', 'customerCode customerName accountingCode')
    .populate('mappedFpoIds', 'fpoCode fpoName status')
    .populate('linkedLedgerId', 'name code accountType')
    .populate('mappedLedgerIds', 'name code')
    .populate('mappedStockCategoryIds', 'name code')
    .populate('mappedStockItemIds', 'name code category')
    .populate('creditLimitApprovedBy', 'name email')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!doc) {
    throw errWithCode('Buyer Profile not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function getBuyerProfiles(companyId, query = {}) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };

  if (query.status === 'Active' || query.status === 'Inactive') filter.status = query.status;
  if (query.mappingType && MAPPING_TYPES.includes(query.mappingType)) filter.mappingType = query.mappingType;
  if (query.creditLimitApprovalStatus) filter.creditLimitApprovalStatus = query.creditLimitApprovalStatus;

  if (query.search && trimStr(query.search)) {
    const rx = new RegExp(escapeRegex(trimStr(query.search)), 'i');
    filter.$or = [
      { customerName: rx },
      { customerCode: rx },
      { accountingCode: rx },
      { pan: rx },
      { mobile: rx },
      { contactPerson: rx },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [buyers, total, activeCount, inactiveCount] = await Promise.all([
    Customer.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('mappedFpoIds', 'fpoCode fpoName')
      .populate('linkedLedgerId', 'name code')
      .populate('branchId', 'name code')
      .then((docs) => docs.map((d) => d.toJSON())),
    Customer.countDocuments(filter),
    Customer.countDocuments({ companyId: cId, status: 'Active' }),
    Customer.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    buyers,
    summary: { total: activeCount + inactiveCount, activeCount, inactiveCount },
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function updateBuyerProfile(companyId, id, payload, userId = null) {
  return withLedgerMasterLock(companyId, () => updateBuyerProfileLocked(companyId, id, payload, userId));
}

async function updateBuyerProfileLocked(companyId, id, payload, userId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw errWithCode('Invalid Buyer Profile ID.', 'INVALID_ID', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);

  const existing = await Customer.findOne({ _id: id, companyId: cId });
  if (!existing) throw errWithCode('Buyer Profile not found.', 'NOT_FOUND', 404);

  if (payload.customerCode !== undefined) {
    assertCodeImmutable(existing.customerCode, payload.customerCode, 'Customer Code');
  }
  if (payload.accountingCode !== undefined && existing.accountingCode) {
    assertCodeImmutable(existing.accountingCode, payload.accountingCode, 'Accounting Code');
  }

  const fields = normalizeBuyerPayload(payload, existing);
  await validateBuyerProfileFields(cId, fields);
  await assertNoDuplicatePan(cId, fields.pan, existing._id);
  const requestedLedgerId = await resolveProfileLedgerChoice(cId, 'Customer', payload.linkedLedgerId, {
    mappedLedgerIds: fields.mappedLedgerIds,
    existing,
  });

  const limitChanged = Number(fields.creditLimit) !== Number(existing.creditLimit);
  const limitProvidedChanged = fields.creditLimitProvided !== existing.creditLimitProvided;

  if (!existing.accountingCode) {
    existing.accountingCode = await allocateNextBuyerAccountingCode(cId);
  }

  Object.assign(existing, {
    ...fields,
    city: fields.district,
    // Reset approval status to Pending whenever credit limit amount/flag changes (never trust frontend approval!)
    creditLimitApprovalStatus: !fields.creditLimitProvided
      ? 'Not Required'
      : limitChanged || limitProvidedChanged
      ? 'Pending'
      : existing.creditLimitApprovalStatus,
    creditLimitApprovedBy:
      !fields.creditLimitProvided || limitChanged || limitProvidedChanged
        ? null
        : existing.creditLimitApprovedBy,
    updatedBy: userId || existing.updatedBy,
  });

  try {
    await savePartyDocument(cId, 'Customer', existing, { requestedLedgerId, userId });
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.pan) {
      throw errWithCode('A Buyer Profile with this PAN Number already exists in this company.', 'DUPLICATE_BUYER_PAN', 409);
    }
    throw err;
  }

  return getBuyerProfileById(companyId, existing._id);
}

export async function approveBuyerCreditLimit(companyId, id, decision, approverUserId) {
  return withLedgerMasterLock(companyId, () => approveBuyerCreditLimitLocked(companyId, id, decision, approverUserId));
}

async function approveBuyerCreditLimitLocked(companyId, id, decision, approverUserId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw errWithCode('Invalid Buyer Profile ID.', 'INVALID_ID', 400);
  }
  if (decision !== 'Approved' && decision !== 'Rejected') {
    throw errWithCode('Approval decision must be "Approved" or "Rejected".', 'INVALID_DECISION', 400);
  }

  const buyer = await Customer.findOne({ _id: id, companyId: new mongoose.Types.ObjectId(companyId) });
  if (!buyer) throw errWithCode('Buyer Profile not found.', 'NOT_FOUND', 404);
  if (!buyer.creditLimitProvided) {
    throw errWithCode('Credit limit is not enabled for this Buyer Profile.', 'CREDIT_LIMIT_NOT_ENABLED', 400);
  }

  buyer.creditLimitApprovalStatus = decision;
  buyer.creditLimitApprovedBy = approverUserId || null;
  buyer.updatedBy = approverUserId || buyer.updatedBy;
  // An approved limit also applies to the buyer's ledger, where new sales are checked
  await savePartyDocument(buyer.companyId, 'Customer', buyer, { userId: approverUserId });

  return getBuyerProfileById(companyId, buyer._id);
}

export async function deleteBuyerProfile(companyId, id) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw errWithCode('Valid company ID is required.', 'VALIDATION_ERROR', 400);
  }
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw errWithCode('Invalid Buyer Profile ID.', 'INVALID_ID', 400);
  }
  const cId = new mongoose.Types.ObjectId(companyId);

  const buyer = await Customer.findOne({ _id: id, companyId: cId });
  if (!buyer) throw errWithCode('Buyer Profile not found.', 'NOT_FOUND', 404);

  const subBuyersCount = await Customer.countDocuments({ companyId: cId, mainBuyerId: buyer._id });
  if (subBuyersCount > 0) {
    throw errWithCode(
      `Cannot delete Buyer Profile "${buyer.customerName}" because ${subBuyersCount} sub-buyer(s) are linked to it.`,
      'BUYER_HAS_SUB_BUYERS',
      409
    );
  }

  // Mapped FPOs, Ledgers, Stock Categories, and Stock Items are NEVER cascade-deleted
  const ledgerNote = await deletePartyKeepLedger(cId, 'Customer', buyer, `Buyer Profile "${buyer.customerName}"`);
  return {
    success: true,
    message: `Buyer Profile "${buyer.customerName}" (${buyer.customerCode}) deleted successfully.${ledgerNote}`,
  };
}

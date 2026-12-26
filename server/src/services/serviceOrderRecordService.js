import mongoose from 'mongoose';
import ServiceOrderRecord from '../models/ServiceOrderRecord.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import { previewNextCode, allocateNextCode } from './codeGeneratorService.js';
import { billingError, normalizeIndianState, resolveCounterLedger } from './invoiceBillingHelper.js';
import { determinePartyNature } from './outstandingService.js';
import { getCompanyGroupMap, isCashOrBankLedger } from './voucherService.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney } from '../utils/money.js';
import { escapeRegex } from '../utils/regex.js';

const EDITABLE_STATUSES = ['draft', 'pending_approval'];

function readPercent(value, label, blank) {
  if (value === undefined || value === null || value === '') return blank;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw billingError(`${label} must be between 0 and 100.`);
  }
  return rate;
}

function readTaxableAmount(value) {
  const amount = requireMoney(value, 'Taxable amount');
  if (amount <= 0) throw billingError('Taxable amount must be greater than zero.', 'INVALID_AMOUNT');
  return amount;
}

function readQuantity(value) {
  if (value === undefined || value === null || value === '') return 1;
  const quantity = Number(value);
  if (!Number.isFinite(quantity) || quantity <= 0) throw billingError('Quantity must be greater than zero.');
  return quantity;
}

async function resolveServiceVendor(companyId, vendorId) {
  const vendor = mongoose.Types.ObjectId.isValid(vendorId)
    ? await Ledger.findOne({ _id: vendorId, company: companyId })
    : null;
  if (!vendor) {
    throw billingError('Service Provider / Vendor ledger not found.', 'LEDGER_NOT_FOUND', 404);
  }
  const isPayableParty = (await determinePartyNature(companyId, vendor)) === 'payable';
  if (!isPayableParty || isCashOrBankLedger(vendor, await getCompanyGroupMap(companyId))) {
    throw billingError(`"${vendor.name}" is not a vendor ledger. Select a ledger under Sundry Creditors.`, 'INVALID_PARTY_LEDGER');
  }
  return vendor;
}

async function resolveServiceBranch(companyId, branchId) {
  const branch = mongoose.Types.ObjectId.isValid(branchId)
    ? await Branch.findOne({ _id: branchId, company: companyId })
    : null;
  if (!branch) throw billingError('Branch reference not found.', 'BRANCH_NOT_FOUND', 404);
  return branch;
}

function readServiceStates(branch, vendor, typed = {}) {
  const vendorGstin = vendor?.taxDetails?.gstin || String(typed.vendorGstin || '').trim().toUpperCase();
  return {
    vendorGstin,
    vendorStateCode: normalizeIndianState(typed.vendorStateCode || vendor?.mailingDetails?.state, vendorGstin).code,
    branchStateCode: normalizeIndianState(branch?.stateCode || branch?.state, branch?.gstin).code,
  };
}

async function assertSorNumberFree(companyId, sorNumber, exceptId = null) {
  const taken = await ServiceOrderRecord.exists({
    company: companyId,
    sorNumber,
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  });
  if (taken) {
    throw billingError(`SOR number "${sorNumber}" already exists in this company.`, 'DUPLICATE_SOR_NUMBER', 409);
  }
}

const sorNumberSequence = (companyId) => ({
  companyId,
  entityType: 'ServiceOrderRecord',
  entityPrefix: `SOR-${new Date().getFullYear()}`,
  padLength: 4,
  model: ServiceOrderRecord,
  companyField: 'company',
  codeField: 'sorNumber',
});

/**
 * Calculate inline CGST, SGST, IGST and TDS for a Service Order Record
 */
export function calculateGstAndTds({
  taxableAmount = 0,
  gstRate = 18,
  isGstExempt = false,
  isRcm = false,
  vendorStateCode = '',
  branchStateCode = '',
  tdsSection = 'None',
  tdsRate = 0,
}) {
  const taxable = Math.max(0, Math.round((parseFloat(taxableAmount) || 0) * 100) / 100);
  const rate = isGstExempt ? 0 : Math.max(0, parseFloat(gstRate) || 0);

  let cgstRate = 0;
  let cgstAmount = 0;
  let sgstRate = 0;
  let sgstAmount = 0;
  let igstRate = 0;
  let igstAmount = 0;

  if (rate > 0 && !isGstExempt) {
    const vCode = String(vendorStateCode || '').trim();
    const bCode = String(branchStateCode || '').trim();
    const isIntraState = vCode && bCode && vCode === bCode;

    if (isIntraState) {
      cgstRate = rate / 2;
      sgstRate = rate / 2;
      cgstAmount = Math.round(((taxable * cgstRate) / 100) * 100) / 100;
      sgstAmount = Math.round(((taxable * sgstRate) / 100) * 100) / 100;
    } else {
      igstRate = rate;
      igstAmount = Math.round(((taxable * igstRate) / 100) * 100) / 100;
    }
  }

  const totalGstAmount = Math.round((cgstAmount + sgstAmount + igstAmount) * 100) / 100;
  // Under RCM, GST is paid directly by company to Govt; vendor receives taxable amount
  const totalAmount = isRcm
    ? taxable
    : Math.round((taxable + totalGstAmount) * 100) / 100;

  let computedTdsAmount = 0;
  const numTdsRate = tdsSection !== 'None' ? Math.max(0, parseFloat(tdsRate) || 0) : 0;
  if (numTdsRate > 0) {
    computedTdsAmount = Math.round(((taxable * numTdsRate) / 100) * 100) / 100;
  }

  const netPayableAmount = Math.max(0, Math.round((totalAmount - computedTdsAmount) * 100) / 100);

  return {
    taxableAmount: taxable,
    gstRate: rate,
    cgstRate,
    cgstAmount,
    sgstRate,
    sgstAmount,
    igstRate,
    igstAmount,
    totalGstAmount,
    totalAmount,
    tdsSection,
    tdsRate: numTdsRate,
    tdsAmount: computedTdsAmount,
    netPayableAmount,
  };
}

/**
 * Preview the next sequential SOR number (e.g. SOR-2026-0001) without using it up
 */
export async function getNextSorNumber(companyId) {
  return (await previewNextCode(sorNumberSequence(companyId))).code;
}

/**
 * Create a new Service Order Record
 */
export async function createServiceOrderRecord(companyId, data, userId, options = {}) {
  return withCompanyBooksLock(companyId, () => createServiceOrderRecordLocked(companyId, data, userId, options));
}

async function createServiceOrderRecordLocked(companyId, data, userId, { canApprove = false } = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);

  const status = data.status || 'draft';
  if (![...EDITABLE_STATUSES, 'approved'].includes(status)) {
    throw billingError(`A service order cannot be created with status "${status}".`, 'INVALID_STATUS');
  }
  if (status === 'approved' && !canApprove) {
    throw billingError('You do not have permission to approve service orders. Save it as a draft instead.', 'FORBIDDEN', 403);
  }

  const vendor = await resolveServiceVendor(compId, data.vendor);
  const expenseLedger = await resolveCounterLedger(compId, data.expenseLedger, 'Expense Account', { required: true });

  let branchId = data.branch;
  if (!branchId) {
    const defaultBranch = await Branch.findOne({ company: compId, isMain: true }) ||
      await Branch.findOne({ company: compId });
    branchId = defaultBranch?._id;
  }
  const branch = await resolveServiceBranch(compId, branchId);

  const { vendorGstin, vendorStateCode, branchStateCode } = readServiceStates(branch, vendor, data);

  const calc = calculateGstAndTds({
    taxableAmount: readTaxableAmount(data.taxableAmount),
    gstRate: readPercent(data.gstRate, 'GST rate', 18),
    isGstExempt: Boolean(data.isGstExempt),
    isRcm: Boolean(data.isRcm),
    vendorStateCode,
    branchStateCode,
    tdsSection: data.tdsSection || 'None',
    tdsRate: readPercent(data.tdsRate, 'TDS rate', 0),
  });
  const quantity = readQuantity(data.quantity);
  const rate = requireMoney(data.rate, 'Rate') || calc.taxableAmount;

  const typedNumber = String(data.sorNumber || '').trim().toUpperCase();
  if (typedNumber) await assertSorNumberFree(compId, typedNumber);

  const sor = new ServiceOrderRecord({
    company: compId,
    branch: branch._id,
    sorNumber: typedNumber || 'AUTO',
    orderDate: data.orderDate ? new Date(data.orderDate) : new Date(),
    completionDate: data.completionDate ? new Date(data.completionDate) : null,
    vendor: vendor._id,
    vendorName: vendor.name,
    vendorGstin,
    vendorStateCode,
    placeOfSupply: data.placeOfSupply || branch.state || '',
    serviceChargeItem: data.serviceChargeItem || null,
    expenseLedger: expenseLedger._id,
    expenseLedgerName: expenseLedger.name,
    sacCode: data.sacCode?.trim() || '',
    description: data.description?.trim() || 'Service procurement order',
    quantity,
    rate,
    taxableAmount: calc.taxableAmount,
    isGstExempt: Boolean(data.isGstExempt),
    exemptionReason: String(data.exemptionReason || data.gstExemptionReason || '').trim(),
    isRcm: Boolean(data.isRcm),
    gstRate: calc.gstRate,
    cgstRate: calc.cgstRate,
    cgstAmount: calc.cgstAmount,
    sgstRate: calc.sgstRate,
    sgstAmount: calc.sgstAmount,
    igstRate: calc.igstRate,
    igstAmount: calc.igstAmount,
    totalGstAmount: calc.totalGstAmount,
    totalAmount: calc.totalAmount,
    tdsSection: calc.tdsSection,
    tdsRate: calc.tdsRate,
    tdsAmount: calc.tdsAmount,
    netPayableAmount: calc.netPayableAmount,
    costCentreAllocations: Array.isArray(data.costCentreAllocations) ? data.costCentreAllocations : [],
    status,
    approvedBy: status === 'approved' ? userId || null : null,
    approvedAt: status === 'approved' ? new Date() : null,
    remarks: data.remarks?.trim() || '',
    createdBy: userId || null,
    updatedBy: userId || null,
  });

  await sor.validate();
  if (!typedNumber) sor.sorNumber = (await allocateNextCode(sorNumberSequence(companyId))).code;
  await sor.save();
  return sor;
}

/**
 * List Service Order Records with filters, search, and pagination
 */
export async function listServiceOrderRecords(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    search,
    status,
    vendor,
    vendorId = vendor,
    expenseLedgerId,
    branch,
    branchId = branch,
    startDate,
    endDate,
    fromDate = startDate,
    toDate = endDate,
    page = 1,
    limit = 50,
  } = query;

  const filter = { company: compId };

  if (status && status !== 'all') {
    filter.status = status;
  }
  if (vendorId && mongoose.Types.ObjectId.isValid(vendorId)) {
    filter.vendor = new mongoose.Types.ObjectId(vendorId);
  }
  if (expenseLedgerId && mongoose.Types.ObjectId.isValid(expenseLedgerId)) {
    filter.expenseLedger = new mongoose.Types.ObjectId(expenseLedgerId);
  }
  if (query._branchScope?.isFiltered) {
    filter.branch = query._branchScope.mongoFilter;
  } else if (branchId && branchId !== 'all' && mongoose.Types.ObjectId.isValid(branchId)) {
    filter.branch = new mongoose.Types.ObjectId(branchId);
  }

  if (fromDate || toDate) {
    filter.orderDate = {};
    if (fromDate) filter.orderDate.$gte = new Date(fromDate);
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      filter.orderDate.$lte = end;
    }
  }

  if (search && search.trim()) {
    const q = escapeRegex(search.trim());
    filter.$or = [
      { sorNumber: { $regex: q, $options: 'i' } },
      { vendorName: { $regex: q, $options: 'i' } },
      { expenseLedgerName: { $regex: q, $options: 'i' } },
      { description: { $regex: q, $options: 'i' } },
      { sacCode: { $regex: q, $options: 'i' } },
    ];
  }

  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const skip = (p - 1) * l;

  const [records, total] = await Promise.all([
    ServiceOrderRecord.find(filter)
      .populate('vendor', 'name code mobile gstin')
      .populate('expenseLedger', 'name code')
      .populate('branch', 'name code')
      .populate('approvedBy', 'name email')
      .populate('billedVoucher', 'voucherNumber date totalDebit totalCredit')
      .sort({ orderDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(l)
      .lean(),
    ServiceOrderRecord.countDocuments(filter),
  ]);

  // Aggregate stats
  const statsAggregate = await ServiceOrderRecord.aggregate([
    { $match: { company: compId, ...(filter.branch !== undefined ? { branch: filter.branch } : {}) } },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        totalValue: { $sum: '$totalAmount' },
        approvedOrders: {
          $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] },
        },
        pendingOrders: {
          $sum: { $cond: [{ $eq: ['$status', 'pending_approval'] }, 1, 0] },
        },
        draftOrders: {
          $sum: { $cond: [{ $eq: ['$status', 'draft'] }, 1, 0] },
        },
        billedOrders: {
          $sum: { $cond: [{ $eq: ['$status', 'billed'] }, 1, 0] },
        },
      },
    },
  ]);

  const stats = statsAggregate[0] || {
    totalOrders: 0,
    totalValue: 0,
    approvedOrders: 0,
    pendingOrders: 0,
    draftOrders: 0,
    billedOrders: 0,
  };

  return {
    records,
    total,
    page: p,
    limit: l,
    totalPages: Math.ceil(total / l),
    pagination: { page: p, limit: l, total, pages: Math.max(1, Math.ceil(total / l)) },
    stats,
  };
}

/**
 * Get Service Order Record by ID
 */
export async function getServiceOrderRecordById(companyId, id) {
  const sor = await ServiceOrderRecord.findOne({
    _id: id,
    company: companyId,
  })
    .populate('vendor', 'name code mobile gstin address city state')
    .populate('expenseLedger', 'name code')
    .populate('branch', 'name code state stateCode')
    .populate('serviceChargeItem', 'serviceName serviceCode')
    .populate('approvedBy', 'name email username')
    .populate('createdBy', 'name email username')
    .populate('billedVoucher', 'voucherNumber date totalDebit totalCredit')
    .lean();

  if (!sor) {
    const err = new Error('Service Order Record not found.');
    err.statusCode = 404;
    throw err;
  }

  return sor;
}

/**
 * Update an existing Service Order Record
 */
export async function updateServiceOrderRecord(companyId, id, data, userId) {
  return withCompanyBooksLock(companyId, () => updateServiceOrderRecordLocked(companyId, id, data, userId));
}

async function updateServiceOrderRecordLocked(companyId, id, data, userId) {
  const sor = await ServiceOrderRecord.findOne({ _id: id, company: companyId });
  if (!sor) {
    const err = new Error('Service Order Record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (sor.status === 'billed') {
    throw billingError('Cannot modify a Service Order that is already billed.', 'SERVICE_ORDER_ALREADY_BILLED');
  }
  if (!EDITABLE_STATUSES.includes(sor.status)) {
    throw billingError(`This service order is ${sor.status} and can no longer be edited.`, 'SERVICE_ORDER_LOCKED');
  }

  const isChanged = (value, saved) => Boolean(value) && String(value?._id || value) !== String(saved);
  if (isChanged(data.vendor, sor.vendor)) {
    const vendor = await resolveServiceVendor(sor.company, data.vendor?._id || data.vendor);
    sor.vendor = vendor._id;
    sor.vendorName = vendor.name;
    sor.vendorGstin = '';
    sor.vendorStateCode = '';
  }
  if (isChanged(data.expenseLedger, sor.expenseLedger)) {
    const expenseLedger = await resolveCounterLedger(sor.company, data.expenseLedger, 'Expense Account', { required: true });
    sor.expenseLedger = expenseLedger._id;
    sor.expenseLedgerName = expenseLedger.name;
  }
  if (isChanged(data.branch, sor.branch)) {
    sor.branch = (await resolveServiceBranch(sor.company, data.branch?._id || data.branch))._id;
  }
  const typedNumber = String(data.sorNumber || '').trim().toUpperCase();
  if (typedNumber && typedNumber !== sor.sorNumber) {
    await assertSorNumberFree(sor.company, typedNumber, sor._id);
    sor.sorNumber = typedNumber;
  }

  // Recalculate if financial figures changed
  const taxable = data.taxableAmount !== undefined ? readTaxableAmount(data.taxableAmount) : sor.taxableAmount;
  const gstRate = readPercent(data.gstRate, 'GST rate', sor.gstRate);
  const isGstExempt = data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : sor.isGstExempt;
  const isRcm = data.isRcm !== undefined ? Boolean(data.isRcm) : sor.isRcm;
  const tdsSection = data.tdsSection !== undefined ? data.tdsSection : sor.tdsSection;
  const tdsRate = readPercent(data.tdsRate, 'TDS rate', sor.tdsRate);

  const branch = await Branch.findById(sor.branch);
  const vendorLedger = await Ledger.findById(sor.vendor).select('taxDetails mailingDetails').lean();
  const states = readServiceStates(branch, vendorLedger, {
    vendorGstin: data.vendorGstin || sor.vendorGstin,
    vendorStateCode: data.vendorStateCode || sor.vendorStateCode,
  });
  sor.vendorGstin = states.vendorGstin;
  sor.vendorStateCode = states.vendorStateCode;
  const calc = calculateGstAndTds({
    taxableAmount: taxable,
    gstRate,
    isGstExempt,
    isRcm,
    vendorStateCode: states.vendorStateCode,
    branchStateCode: states.branchStateCode,
    tdsSection,
    tdsRate,
  });

  if (data.description) sor.description = data.description.trim();
  if (data.sacCode !== undefined) sor.sacCode = data.sacCode.trim();
  if (data.quantity !== undefined) sor.quantity = readQuantity(data.quantity);
  if (data.rate !== undefined) sor.rate = requireMoney(data.rate, 'Rate') || calc.taxableAmount;
  if (data.orderDate) sor.orderDate = new Date(data.orderDate);
  if (data.completionDate !== undefined) sor.completionDate = data.completionDate ? new Date(data.completionDate) : null;
  if (data.status && data.status !== sor.status) {
    if (!EDITABLE_STATUSES.includes(data.status)) {
      throw billingError('Use Approve or Cancel to change the status of a service order.', 'INVALID_STATUS');
    }
    sor.status = data.status;
  }
  if (data.remarks !== undefined) sor.remarks = data.remarks.trim();
  if (data.costCentreAllocations) sor.costCentreAllocations = data.costCentreAllocations;

  sor.taxableAmount = calc.taxableAmount;
  sor.isGstExempt = isGstExempt;
  sor.exemptionReason = String(data.exemptionReason ?? data.gstExemptionReason ?? sor.exemptionReason ?? '').trim();
  sor.isRcm = isRcm;
  sor.gstRate = calc.gstRate;
  sor.cgstRate = calc.cgstRate;
  sor.cgstAmount = calc.cgstAmount;
  sor.sgstRate = calc.sgstRate;
  sor.sgstAmount = calc.sgstAmount;
  sor.igstRate = calc.igstRate;
  sor.igstAmount = calc.igstAmount;
  sor.totalGstAmount = calc.totalGstAmount;
  sor.totalAmount = calc.totalAmount;
  sor.tdsSection = calc.tdsSection;
  sor.tdsRate = calc.tdsRate;
  sor.tdsAmount = calc.tdsAmount;
  sor.netPayableAmount = calc.netPayableAmount;
  sor.updatedBy = userId || null;

  await sor.save();
  return sor;
}

/**
 * Approve a Service Order Record
 */
export async function approveServiceOrderRecord(companyId, id, userId) {
  return withCompanyBooksLock(companyId, () => approveServiceOrderRecordLocked(companyId, id, userId));
}

async function approveServiceOrderRecordLocked(companyId, id, userId) {
  const sor = await ServiceOrderRecord.findOne({ _id: id, company: companyId });
  if (!sor) {
    const err = new Error('Service Order Record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (sor.status === 'cancelled') {
    const err = new Error('Cannot approve a cancelled Service Order.');
    err.statusCode = 400;
    throw err;
  }

  if (!EDITABLE_STATUSES.includes(sor.status)) {
    throw billingError(`This service order is already ${sor.status}.`, 'ALREADY_APPROVED', 409);
  }

  sor.status = 'approved';
  sor.approvedBy = userId || null;
  sor.approvedAt = new Date();
  sor.updatedBy = userId || null;

  await sor.save();
  return sor;
}

/**
 * Cancel a Service Order Record
 */
export async function cancelServiceOrderRecord(companyId, id, reason = '', userId = null) {
  return withCompanyBooksLock(companyId, () => cancelServiceOrderRecordLocked(companyId, id, reason, userId));
}

async function cancelServiceOrderRecordLocked(companyId, id, reason, userId) {
  const sor = await ServiceOrderRecord.findOne({ _id: id, company: companyId });
  if (!sor) {
    const err = new Error('Service Order Record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (sor.status === 'billed') {
    const err = new Error('Cannot cancel a Service Order that has already been billed.');
    err.statusCode = 400;
    throw err;
  }

  if (sor.status === 'cancelled') {
    throw billingError('This service order is already cancelled.', 'ALREADY_CANCELLED');
  }

  sor.status = 'cancelled';
  sor.remarks = reason ? `${sor.remarks || ''}\nCancellation Reason: ${reason}`.trim() : sor.remarks;
  sor.updatedBy = userId || null;

  await sor.save();
  return sor;
}

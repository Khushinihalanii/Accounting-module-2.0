import mongoose from 'mongoose';
import ServiceOrderRecord from '../models/ServiceOrderRecord.js';
import Ledger from '../models/Ledger.js';
import Branch from '../models/Branch.js';
import Company from '../models/Company.js';
import ServiceChargeOther from '../models/ServiceChargeOther.js';
import MasterSequence from '../models/MasterSequence.js';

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
 * Get next sequential SOR number (e.g. SOR-2026-0001)
 */
export async function getNextSorNumber(companyId) {
  const currentYear = new Date().getFullYear();
  const seqDoc = await MasterSequence.findOneAndUpdate(
    { company: companyId, entity: `service_order_${currentYear}` },
    { $inc: { lastNumber: 1 } },
    { new: true, upsert: true }
  );

  const num = String(seqDoc.lastNumber).padStart(4, '0');
  return `SOR-${currentYear}-${num}`;
}

/**
 * Create a new Service Order Record
 */
export async function createServiceOrderRecord(companyId, data, userId) {
  const compId = new mongoose.Types.ObjectId(companyId);

  // Validate Vendor
  const vendor = await Ledger.findOne({ _id: data.vendor, company: compId });
  if (!vendor) {
    const err = new Error('Service Provider / Vendor ledger not found.');
    err.statusCode = 404;
    throw err;
  }

  // Validate Expense Ledger
  const expenseLedger = await Ledger.findOne({ _id: data.expenseLedger, company: compId });
  if (!expenseLedger) {
    const err = new Error('Expense Account ledger not found.');
    err.statusCode = 404;
    throw err;
  }

  // Validate Branch
  let branchId = data.branch;
  if (!branchId) {
    const defaultBranch = await Branch.findOne({ company: compId, isMain: true }) ||
      await Branch.findOne({ company: compId });
    branchId = defaultBranch?._id;
  }
  const branch = await Branch.findOne({ _id: branchId, company: compId });
  if (!branch) {
    const err = new Error('Branch reference not found.');
    err.statusCode = 404;
    throw err;
  }

  const vendorStateCode = data.vendorStateCode || vendor.stateCode || '';
  const branchStateCode = branch.stateCode || '';

  const calc = calculateGstAndTds({
    taxableAmount: data.taxableAmount,
    gstRate: data.gstRate,
    isGstExempt: Boolean(data.isGstExempt),
    isRcm: Boolean(data.isRcm),
    vendorStateCode,
    branchStateCode,
    tdsSection: data.tdsSection || 'None',
    tdsRate: data.tdsRate || 0,
  });

  const sorNumber = data.sorNumber?.trim()?.toUpperCase() || (await getNextSorNumber(companyId));

  const sor = new ServiceOrderRecord({
    company: compId,
    branch: branch._id,
    sorNumber,
    orderDate: data.orderDate ? new Date(data.orderDate) : new Date(),
    completionDate: data.completionDate ? new Date(data.completionDate) : null,
    vendor: vendor._id,
    vendorName: vendor.name,
    vendorGstin: vendor.gstin || '',
    vendorStateCode,
    placeOfSupply: data.placeOfSupply || branch.state || '',
    serviceChargeItem: data.serviceChargeItem || null,
    expenseLedger: expenseLedger._id,
    expenseLedgerName: expenseLedger.name,
    sacCode: data.sacCode?.trim() || '',
    description: data.description?.trim() || 'Service procurement order',
    quantity: parseFloat(data.quantity) || 1,
    rate: parseFloat(data.rate) || calc.taxableAmount,
    taxableAmount: calc.taxableAmount,
    isGstExempt: Boolean(data.isGstExempt),
    exemptionReason: data.exemptionReason?.trim() || '',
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
    status: data.status || 'draft',
    remarks: data.remarks?.trim() || '',
    createdBy: userId || null,
    updatedBy: userId || null,
  });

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
    vendorId,
    expenseLedgerId,
    branchId,
    fromDate,
    toDate,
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
  if (branchId && branchId !== 'all' && mongoose.Types.ObjectId.isValid(branchId)) {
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
    const q = search.trim();
    filter.$or = [
      { sorNumber: { $regex: q, $options: 'i' } },
      { vendorName: { $regex: q, $options: 'i' } },
      { expenseLedgerName: { $regex: q, $options: 'i' } },
      { description: { $regex: q, $options: 'i' } },
      { sacCode: { $regex: q, $options: 'i' } },
    ];
  }

  const p = Math.max(1, parseInt(page, 10));
  const l = Math.min(100, Math.max(1, parseInt(limit, 10)));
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
    { $match: { company: compId } },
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
  const sor = await ServiceOrderRecord.findOne({ _id: id, company: companyId });
  if (!sor) {
    const err = new Error('Service Order Record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (sor.status === 'billed') {
    const err = new Error('Cannot modify a Service Order that is already billed.');
    err.statusCode = 400;
    throw err;
  }

  // Recalculate if financial figures changed
  const taxable = data.taxableAmount !== undefined ? data.taxableAmount : sor.taxableAmount;
  const gstRate = data.gstRate !== undefined ? data.gstRate : sor.gstRate;
  const isGstExempt = data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : sor.isGstExempt;
  const isRcm = data.isRcm !== undefined ? Boolean(data.isRcm) : sor.isRcm;
  const tdsSection = data.tdsSection !== undefined ? data.tdsSection : sor.tdsSection;
  const tdsRate = data.tdsRate !== undefined ? data.tdsRate : sor.tdsRate;

  const branch = await Branch.findById(sor.branch);
  const calc = calculateGstAndTds({
    taxableAmount: taxable,
    gstRate,
    isGstExempt,
    isRcm,
    vendorStateCode: data.vendorStateCode || sor.vendorStateCode,
    branchStateCode: branch?.stateCode || '',
    tdsSection,
    tdsRate,
  });

  if (data.description) sor.description = data.description.trim();
  if (data.sacCode !== undefined) sor.sacCode = data.sacCode.trim();
  if (data.quantity !== undefined) sor.quantity = parseFloat(data.quantity) || 1;
  if (data.rate !== undefined) sor.rate = parseFloat(data.rate) || calc.taxableAmount;
  if (data.orderDate) sor.orderDate = new Date(data.orderDate);
  if (data.completionDate !== undefined) sor.completionDate = data.completionDate ? new Date(data.completionDate) : null;
  if (data.status && ['draft', 'pending_approval'].includes(data.status)) sor.status = data.status;
  if (data.remarks !== undefined) sor.remarks = data.remarks.trim();
  if (data.costCentreAllocations) sor.costCentreAllocations = data.costCentreAllocations;

  sor.taxableAmount = calc.taxableAmount;
  sor.isGstExempt = isGstExempt;
  sor.exemptionReason = data.exemptionReason !== undefined ? data.exemptionReason.trim() : sor.exemptionReason;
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

  sor.status = 'cancelled';
  sor.remarks = reason ? `${sor.remarks || ''}\nCancellation Reason: ${reason}`.trim() : sor.remarks;
  sor.updatedBy = userId || null;

  await sor.save();
  return sor;
}

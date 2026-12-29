import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog.js';
import Company from '../models/Company.js';
import InventoryVoucher, { GOODS_RECEIPT_TYPE } from '../models/InventoryVoucher.js';
import StockBatchLot from '../models/StockBatchLot.js';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import Transporter from '../models/Transporter.js';
import Vendor from '../models/Vendor.js';
import Warehouse from '../models/Warehouse.js';
import { validateCompanyBranch } from '../utils/branchAccess.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney, roundMoney } from '../utils/money.js';
import { escapeRegex } from '../utils/regex.js';
import { cleanName } from '../utils/textInput.js';
import { calculateInventoryRow, getNextInventoryVoucherNumber } from './inventoryVoucherService.js';
import { runAtomicTransaction } from './invoiceBillingHelper.js';
import {
  applyStockMovements,
  assertStockMasters,
  assertStockSufficient,
  cancelStockMovements,
  removeStockMovements,
  requireQuantity,
} from './stockBalanceService.js';
import { releaseInventoryVoucherLinks } from './voucherLinkService.js';
import { resolveVoucherDate } from './voucherService.js';

/**
 * Goods Receipt Note (GRN).
 *
 * A GRN is an InventoryVoucher of type "Goods Receipt Note". Stock moves only on approval, through the central
 * stockBalanceService, and no accounting entry is made. Status "posted" means approved.
 *
 *   draft -> pending_approval -> posted
 *     ^            |               |
 *     +- edit - rejected       cancelled (stock taken back, movements kept as history)
 */

const EDITABLE = ['draft', 'rejected'];
const MAX_ROWS = 200;
const INDIA_OFFSET_MS = 330 * 60 * 1000;

function grnError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

const isId = (value) => mongoose.Types.ObjectId.isValid(String(value || ''));
const sameId = (a, b) => Boolean(a && b) && String(a._id || a) === String(b._id || b);
const roundQty = (value) => Math.round(value * 10000) / 10000;

function readText(value, label, max) {
  const text = cleanName(value, label);
  if (text.length > max) throw grnError(`${label} cannot exceed ${max} characters.`);
  return text;
}

function readRemarks(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw grnError('Remarks must be text.');
  if (value.trim().length > 1000) throw grnError('Remarks cannot exceed 1000 characters.');
  return value.trim();
}

/** Reads a calendar date and refuses dates after today in India: goods cannot be received tomorrow. */
function readDay(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const key = String(value instanceof Date ? value.toISOString() : value).slice(0, 10);
  const date = new Date(`${key}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== key) {
    throw grnError(`${label} is not a valid date.`);
  }
  const today = new Date(Date.now() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
  if (key > today) throw grnError(`${label} cannot be in the future.`);
  return date;
}

/** Reads an optional calendar date without restricting future dates (e.g. expiry dates). */
function readOptionalDate(value, label) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object' && !(value instanceof Date)) {
    throw grnError(`${label} is not a valid date.`);
  }
  const key = String(value instanceof Date ? value.toISOString() : value).slice(0, 10);
  const date = new Date(`${key}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== key) {
    throw grnError(`${label} is not a valid date.`);
  }
  return date;
}

function readReason(value, label) {
  const reason = readText(value, label, 300);
  if (!reason) throw grnError(`${label} is required.`, 400, 'REASON_REQUIRED');
  return reason;
}

const historyEntry = (action, userId, reason = '') => ({ action, by: userId || null, at: new Date(), reason });

async function writeAudit(action, receipt, userId, { from, reason = '' } = {}) {
  try {
    await AuditLog.create({
      action,
      targetType: 'GoodsReceiptNote',
      targetId: receipt._id,
      targetName: receipt.voucherNumber,
      company: receipt.company,
      performedBy: userId || null,
      oldValues: from ? { status: from } : null,
      newValues: { status: receipt.status, grandTotal: receipt.grandTotal },
      reason,
    });
  } catch (err) {
    console.error('[GRN] audit log was not written:', err.message);
  }
}

async function loadReceipt(companyId, id) {
  const receipt = isId(id)
    ? await InventoryVoucher.findOne({ _id: id, company: companyId, voucherType: GOODS_RECEIPT_TYPE })
    : null;
  if (!receipt) throw grnError('Goods Receipt Note not found.', 404, 'NOT_FOUND');
  return receipt;
}

/** The godown must be one of this branch, or one shared by all branches. */
async function resolveGodown(companyId, branchId, godownId) {
  if (!godownId) return null;
  const godown = isId(godownId) ? await Warehouse.findOne({ _id: godownId, company: companyId }).lean() : null;
  if (!godown) throw grnError('Selected godown was not found in this company.', 404, 'WAREHOUSE_NOT_FOUND');
  if (godown.status === 'inactive') throw grnError(`Godown "${godown.name}" is inactive.`, 400, 'WAREHOUSE_INACTIVE');
  if (godown.branch && !sameId(godown.branch, branchId)) {
    throw grnError(`Godown "${godown.name}" belongs to another branch.`, 400, 'WAREHOUSE_BRANCH_MISMATCH');
  }
  return godown;
}

async function resolveSupplier(companyId, supplierId) {
  if (!supplierId) return null;
  const supplier = isId(supplierId)
    ? await Vendor.findOne({ _id: supplierId, companyId })
        .select('vendorCode accountingCode vendorName gstin address addressLine2 city district state pinCode linkedLedgerId status')
        .lean()
    : null;
  if (!supplier) throw grnError('Selected supplier was not found in this company.', 404, 'SUPPLIER_NOT_FOUND');
  if (supplier.status !== 'Active') {
    throw grnError(`Supplier "${supplier.vendorName}" is inactive.`, 400, 'SUPPLIER_INACTIVE');
  }
  return supplier;
}

async function resolveTransporter(companyId, transporterId) {
  if (!transporterId) return null;
  const transporter = isId(transporterId)
    ? await Transporter.findOne({ _id: transporterId, companyId }).select('transporterName status').lean()
    : null;
  if (!transporter) throw grnError('Selected transporter was not found in this company.', 404, 'TRANSPORTER_NOT_FOUND');
  if (transporter.status !== 'Active') throw grnError(`Transporter "${transporter.transporterName}" is inactive.`);
  return transporter;
}

function requireDecimals(quantity, uom, label) {
  if (!uom) return;
  const places = Number(uom.decimalPlaces || 0);
  if (Math.abs(quantity - Number(quantity.toFixed(places))) > 1e-9) {
    throw grnError(
      places === 0
        ? `${label} must be a whole number: ${uom.name} (${uom.symbol}) has no decimal places in the Unit Master.`
        : `${label} can have at most ${places} decimal places for ${uom.name} (${uom.symbol}).`
    );
  }
}

/** Item details and GST come from the Item Master, never from the browser. Amounts are on the accepted quantity. */
async function buildRows(companyId, rows, godown) {
  if (rows === undefined || rows === null) return [];
  if (!Array.isArray(rows)) throw grnError('Material rows are not valid.');
  if (rows.length > MAX_ROWS) throw grnError(`A GRN can have at most ${MAX_ROWS} material rows.`);
  if (rows.length === 0) return [];

  rows.forEach((row, index) => {
    if (!isId(row?.stockItem)) throw grnError(`Row ${index + 1}: Please select an item.`);
  });
  const items = await StockItem.find({ _id: { $in: rows.map((r) => r.stockItem) }, company: companyId })
    .populate('uom', 'name symbol decimalPlaces')
    .lean();
  const itemById = new Map(items.map((item) => [String(item._id), item]));

  return rows.map((row, index) => {
    const label = `Row ${index + 1}`;
    const item = itemById.get(String(row.stockItem));
    if (!item) throw grnError(`${label}: The item was not found in this company.`, 404, 'STOCK_ITEM_NOT_FOUND');
    if (item.status === 'inactive') throw grnError(`${label}: "${item.name}" is inactive.`, 400, 'STOCK_ITEM_INACTIVE');
    if (item.isInventoryItem === false || item.isPurchaseItem === false) {
      throw grnError(`${label}: "${item.name}" is not marked as Inventory Item and Purchase Item in the Item Master.`, 400, 'ITEM_NOT_PURCHASABLE');
    }

    const quantityOf = (field, name) => {
      const quantity = requireQuantity(row[field], `${label}: ${name}`, { allowZero: true });
      requireDecimals(quantity, item.uom, `${label}: ${name}`);
      return quantity;
    };
    const ordered = quantityOf('orderedQuantity', 'Ordered quantity');
    const received = quantityOf('receivedQuantity', 'Received quantity');
    const rejected = quantityOf('rejectedQuantity', 'Rejected quantity');
    if (rejected > received) {
      throw grnError(`${label}: Rejected quantity (${rejected}) cannot be more than received quantity (${received}).`);
    }

    const lotNumber = readText(row.lotNumber, `${label}: Lot number`, 64);
    const manufactureDate = readOptionalDate(row.manufactureDate, `${label}: Manufacture date`);
    const expiryDate = readOptionalDate(row.expiryDate, `${label}: Expiry date`);
    if (manufactureDate && expiryDate && expiryDate < manufactureDate) {
      throw grnError(`${label}: Expiry date cannot be earlier than manufacture date.`);
    }

    const calc = calculateInventoryRow({
      quantity: roundQty(received - rejected),
      rate: requireMoney(row.rate, `${label}: Rate`),
      gstRate: Number(item.gstRate || 0),
    });
    return {
      stockItem: item._id,
      itemCode: item.code || '',
      itemName: item.name,
      itemCategory: item.category || null,
      hsnCode: item.hsnCode || '',
      uom: item.uom?.symbol || '',
      warehouse: godown?._id || null,
      orderedQuantity: ordered,
      receivedQuantity: received,
      rejectedQuantity: rejected,
      rejectionReason: rejected > 0 ? readText(row.rejectionReason, `${label}: Rejection reason`, 300) : '',
      lotNumber,
      manufactureDate,
      expiryDate,
      quantity: calc.quantity,
      rate: calc.rate,
      taxableAmount: calc.taxableAmount,
      gstRate: calc.gstRate,
      gstAmount: calc.gstAmount,
      totalAmount: calc.totalAmount,
    };
  });
}

/** Turns the form into document fields. A draft may be incomplete, but whatever is filled in must be right. */
async function readForm(companyId, branch, data) {
  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  const date = readDay(data.date, 'GRN date');
  if (!date) throw grnError('GRN date is required.');
  resolveVoucherDate(company, date);

  const [godown, supplier, transporter] = await Promise.all([
    resolveGodown(companyId, branch._id, data.godown),
    resolveSupplier(companyId, data.supplier),
    resolveTransporter(companyId, data.transporter),
  ]);
  const items = await buildRows(companyId, data.items, godown);
  const total = (field) => roundMoney(items.reduce((sum, row) => sum + row[field], 0));
  const sourceRefId = readText(data.sourceRefId, 'Source reference ID', 128) || null;

  return {
    voucher: {
      branch: branch._id,
      date,
      sourceRefId,
      destinationWarehouse: godown?._id || null,
      party: supplier?.linkedLedgerId || null,
      items,
      subtotal: total('taxableAmount'),
      taxTotal: total('gstAmount'),
      grandTotal: total('totalAmount'),
      narration: readRemarks(data.remarks),
    },
    receipt: {
      supplier: supplier?._id || null,
      supplierCode: supplier?.accountingCode || supplier?.vendorCode || '',
      supplierName: supplier?.vendorName || '',
      supplierGstin: supplier?.gstin || '',
      supplierAddress: supplier
        ? [supplier.address, supplier.addressLine2, supplier.city, supplier.district, supplier.state, supplier.pinCode]
            .map((part) => String(part || '').trim())
            .filter((part, index, all) => part && all.indexOf(part) === index)
            .join(', ')
        : '',
      supplierInvoiceNumber: readText(data.supplierInvoiceNumber, 'Supplier invoice number', 60),
      supplierInvoiceDate: readDay(data.supplierInvoiceDate, 'Supplier invoice date'),
      challanNumber: readText(data.challanNumber, 'Challan number', 60),
      challanDate: readDay(data.challanDate, 'Challan date'),
      transporter: transporter?._id || null,
      transporterName: transporter?.transporterName || '',
      vehicleNumber: readText(data.vehicleNumber, 'Vehicle number', 30).toUpperCase(),
      lrNumber: readText(data.lrNumber, 'LR number', 60),
    },
  };
}

/** Everything a GRN needs before it can be approved. Checked on submit and once more on approval. */
async function assertComplete(companyId, receipt) {
  const grn = receipt.goodsReceipt;
  if (!grn.supplier) throw grnError('Select the supplier before submitting.');
  if (!grn.challanNumber || !grn.challanDate) throw grnError('Challan number and challan date are required.');
  if (grn.supplierInvoiceNumber && !grn.supplierInvoiceDate) throw grnError('Enter the supplier invoice date.');
  if (!receipt.destinationWarehouse) throw grnError('Select the godown before submitting.');
  if (!receipt.items.length) throw grnError('Add at least one item before submitting.');
  receipt.items.forEach((row, index) => {
    const label = `Row ${index + 1} (${row.itemName})`;
    if (!(row.receivedQuantity > 0)) throw grnError(`${label}: Received quantity must be greater than zero.`);
    if (row.rejectedQuantity > 0 && !row.rejectionReason) throw grnError(`${label}: Enter the rejection reason.`);
  });

  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  resolveVoucherDate(company, receipt.date);
  await validateCompanyBranch(companyId, receipt.branch, { requireActive: true });
  await Promise.all([
    resolveSupplier(companyId, grn.supplier),
    resolveGodown(companyId, receipt.branch, receipt.destinationWarehouse),
    assertStockMasters(companyId, {
      itemIds: receipt.items.map((row) => row.stockItem),
      warehouseIds: receipt.items.map((row) => row.warehouse),
    }),
  ]);
}

/** Whoever created, edited or submitted a GRN may not approve or reject it. */
export function isReceiptMaker(receipt, userId) {
  const grn = receipt.goodsReceipt || {};
  return (
    sameId(receipt.createdBy, userId) ||
    sameId(grn.submittedBy, userId) ||
    (grn.history || []).some((h) => ['created', 'edited', 'submitted'].includes(h.action) && sameId(h.by, userId))
  );
}

/** The same challan of the same supplier on another live GRN usually means it is being entered twice. */
async function findWarnings(receipt) {
  const grn = receipt.goodsReceipt;
  if (!grn?.supplier || !grn.challanNumber || receipt.status === 'cancelled') return [];
  const others = await InventoryVoucher.find({
    company: receipt.company,
    voucherType: GOODS_RECEIPT_TYPE,
    _id: { $ne: receipt._id },
    status: { $ne: 'cancelled' },
    'goodsReceipt.supplier': grn.supplier._id || grn.supplier,
    'goodsReceipt.challanNumber': new RegExp(`^${escapeRegex(grn.challanNumber)}$`, 'i'),
  })
    .select('voucherNumber')
    .limit(5)
    .lean();
  if (!others.length) return [];
  return [
    `Challan ${grn.challanNumber} of this supplier is already entered in ${others.map((o) => o.voucherNumber).join(', ')}. Please check that the material is not received twice.`,
  ];
}

export async function getNextGoodsReceiptNumber(companyId) {
  return (await getNextInventoryVoucherNumber(companyId, GOODS_RECEIPT_TYPE)).nextNumber;
}

export async function getGoodsReceipt(companyId, id, userId = null) {
  const { _id } = await loadReceipt(companyId, id);
  const receipt = await InventoryVoucher.findById(_id)
    .populate('company', 'name legalName address city state pinCode gstin phone')
    .populate('branch', 'name code address city district state pinCode gstin')
    .populate('destinationWarehouse', 'name code address')
    .populate('items.itemCategory', 'name code')
    .populate('createdBy', 'name')
    .populate('goodsReceipt.submittedBy', 'name')
    .populate('goodsReceipt.approvedBy', 'name')
    .populate('goodsReceipt.rejectedBy', 'name')
    .populate('goodsReceipt.cancelledBy', 'name')
    .populate('goodsReceipt.history.by', 'name')
    .lean();
  const [movements, warnings] = await Promise.all([
    StockMovement.find({ company: companyId, inventoryVoucher: _id })
      .select('date stockItem warehouse movementType quantity rate amount status createdAt updatedAt')
      .populate('stockItem', 'name code')
      .populate('warehouse', 'name code')
      .sort({ createdAt: 1 })
      .lean(),
    findWarnings(receipt),
  ]);
  return { receipt, movements, warnings, isMaker: isReceiptMaker(receipt, userId) };
}

export async function listGoodsReceipts(companyId, query = {}, branchScope = null) {
  const base = { company: new mongoose.Types.ObjectId(String(companyId)), voucherType: GOODS_RECEIPT_TYPE };
  if (branchScope?.isFiltered) base.branch = branchScope.mongoFilter;

  const filter = { ...base };
  if (query.status) filter.status = String(query.status);
  if (isId(query.supplier)) filter['goodsReceipt.supplier'] = new mongoose.Types.ObjectId(String(query.supplier));
  if (isId(query.godown)) filter.destinationWarehouse = new mongoose.Types.ObjectId(String(query.godown));
  const dayStart = (value) => {
    const day = new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(day.getTime())) throw grnError('The date filter is not a valid date.');
    return day;
  };
  if (query.startDate || query.endDate) {
    filter.date = {
      ...(query.startDate ? { $gte: dayStart(query.startDate) } : {}),
      ...(query.endDate ? { $lt: new Date(dayStart(query.endDate).getTime() + 24 * 60 * 60 * 1000) } : {}),
    };
  }
  const search = String(query.search || '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      'voucherNumber',
      'goodsReceipt.supplierName',
      'goodsReceipt.supplierCode',
      'goodsReceipt.challanNumber',
      'goodsReceipt.supplierInvoiceNumber',
      'goodsReceipt.vehicleNumber',
    ].map((field) => ({ [field]: rx }));
  }

  const limit = Math.max(1, Math.min(100, Math.floor(Number(query.limit)) || 20));
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const [receipts, total, byStatus] = await Promise.all([
    InventoryVoucher.find(filter)
      .select(
        [
          'voucherNumber date branch destinationWarehouse status subtotal taxTotal grandTotal createdBy createdAt',
          'items.quantity items.receivedQuantity items.rejectedQuantity',
          ...['supplierName', 'supplierCode', 'challanNumber', 'challanDate', 'supplierInvoiceNumber', 'supplierInvoiceDate']
            .concat(['transporterName', 'vehicleNumber', 'lrNumber', 'approvedBy', 'approvedAt'])
            .map((field) => `goodsReceipt.${field}`),
        ].join(' ')
      )
      .populate('branch', 'name code')
      .populate('destinationWarehouse', 'name code')
      .populate('createdBy', 'name')
      .populate('goodsReceipt.approvedBy', 'name')
      .sort({ date: -1, numericalNumber: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InventoryVoucher.countDocuments(filter),
    InventoryVoucher.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const counts = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  return {
    receipts,
    counts,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createGoodsReceipt(companyId, branch, data, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const form = await readForm(companyId, branch, data);
    const { nextNumber, numericalNumber } = await getNextInventoryVoucherNumber(companyId, GOODS_RECEIPT_TYPE);
    const receipt = await InventoryVoucher.create({
      ...form.voucher,
      company: companyId,
      voucherType: GOODS_RECEIPT_TYPE,
      voucherNumber: nextNumber,
      numericalNumber,
      status: 'draft',
      linkingStatus: 'exempt',
      createdBy: userId,
      updatedBy: userId,
      goodsReceipt: { ...form.receipt, history: [historyEntry('created', userId)] },
    });
    await writeAudit('GRN_CREATED', receipt, userId);
    return getGoodsReceipt(companyId, receipt._id, userId);
  });
}

export async function updateGoodsReceipt(companyId, id, branch, data, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const receipt = await loadReceipt(companyId, id);
    if (!EDITABLE.includes(receipt.status)) {
      throw grnError('Only draft and rejected GRNs can be edited.', 409, 'GRN_NOT_EDITABLE');
    }
    const from = receipt.status;
    const form = await readForm(companyId, branch, data);
    receipt.set({ ...form.voucher, status: 'draft', updatedBy: userId });
    receipt.goodsReceipt.set(form.receipt);
    receipt.goodsReceipt.history.push(historyEntry('edited', userId));
    await receipt.save();
    await writeAudit('GRN_UPDATED', receipt, userId, { from });
    return getGoodsReceipt(companyId, receipt._id, userId);
  });
}

/**
 * Moves the GRN to its next status only if it is still in the status the caller saw, so two users pressing a button
 * together cannot both succeed.
 */
async function moveStatus(receipt, from, set, entry, session = null) {
  const updated = await InventoryVoucher.findOneAndUpdate(
    { _id: receipt._id, company: receipt.company, status: from },
    { $set: set, $push: { 'goodsReceipt.history': entry } },
    { new: true, runValidators: true, ...(session ? { session } : {}) }
  );
  if (!updated) {
    throw grnError('This GRN was just changed by someone else. Please reload it.', 409, 'CONCURRENT_WORKFLOW_CONFLICT');
  }
  return updated;
}

export async function submitGoodsReceipt(companyId, id, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const receipt = await loadReceipt(companyId, id);
    if (!EDITABLE.includes(receipt.status)) {
      throw grnError('Only draft and rejected GRNs can be submitted for approval.', 409, 'INVALID_GRN_STATUS');
    }
    await assertComplete(companyId, receipt);
    const updated = await moveStatus(
      receipt,
      receipt.status,
      {
        status: 'pending_approval',
        updatedBy: userId,
        'goodsReceipt.submittedBy': userId,
        'goodsReceipt.submittedAt': new Date(),
        'goodsReceipt.rejectedBy': null,
        'goodsReceipt.rejectedAt': null,
        'goodsReceipt.rejectionReason': '',
      },
      historyEntry('submitted', userId)
    );
    await writeAudit('GRN_SUBMITTED', updated, userId, { from: receipt.status });
    return getGoodsReceipt(companyId, receipt._id, userId);
  });
}

function assertPendingAndNotMaker(receipt, userId, verb) {
  if (receipt.status !== 'pending_approval') {
    throw grnError(`Only a GRN that is pending approval can be ${verb}.`, 409, 'INVALID_GRN_STATUS');
  }
  if (isReceiptMaker(receipt, userId)) {
    throw grnError(
      `You created, edited or submitted this GRN, so another user must ${verb === 'approved' ? 'approve' : 'reject'} it.`,
      403,
      'SELF_APPROVAL_NOT_ALLOWED'
    );
  }
}

/** Only for a database without transactions, where a failed approval must be taken back by hand. */
async function undoApproval(id) {
  await InventoryVoucher.updateOne(
    { _id: id, status: 'posted' },
    {
      $set: {
        status: 'pending_approval',
        postedAt: null,
        'goodsReceipt.approvedBy': null,
        'goodsReceipt.approvedAt': null,
      },
      $pop: { 'goodsReceipt.history': 1 },
    }
  );
}

export async function approveGoodsReceipt(companyId, id, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const receipt = await loadReceipt(companyId, id);
    assertPendingAndNotMaker(receipt, userId, 'approved');
    await assertComplete(companyId, receipt);
    if (await StockMovement.exists({ company: companyId, inventoryVoucher: receipt._id })) {
      throw grnError('Stock is already posted for this GRN.', 409, 'STOCK_ALREADY_POSTED');
    }

    const acceptedRows = receipt.items.filter((row) => row.quantity > 0);
    if (acceptedRows.length) {
      const itemDocs = await StockItem.find({
        _id: { $in: acceptedRows.map((row) => row.stockItem) },
        company: companyId,
      })
        .select('name expiryRequired')
        .lean();
      const itemById = new Map(itemDocs.map((item) => [String(item._id), item]));
      receipt.items.forEach((row, index) => {
        if (!(row.quantity > 0)) return;
        const item = itemById.get(String(row.stockItem));
        if (item?.expiryRequired && !row.expiryDate) {
          throw grnError(
            `Row ${index + 1} (${row.itemName || item.name}): Expiry date is required for this item.`,
            400,
            'EXPIRY_DATE_REQUIRED'
          );
        }
      });
    }

    // Rejected material never enters stock; a fully rejected row moves nothing
    const movements = receipt.items
      .filter((row) => row.quantity > 0)
      .map((row) => ({
        company: receipt.company,
        branch: receipt.branch,
        inventoryVoucher: receipt._id,
        voucherNumber: receipt.voucherNumber,
        date: receipt.date,
        stockItem: row.stockItem,
        warehouse: row.warehouse,
        movementType: 'in',
        quantity: row.quantity,
        rate: row.rate,
        amount: row.taxableAmount,
        status: 'posted',
        narration: `Goods Receipt Note (${receipt.voucherNumber})`,
        createdBy: userId,
      }));

    // The approval, stock movements, and batch/lots are one transaction: all are saved, or none
    const updated = await runAtomicTransaction(async (session) => {
      const now = new Date();
      const approved = await moveStatus(
        receipt,
        'pending_approval',
        {
          status: 'posted',
          postedAt: now,
          updatedBy: userId,
          'goodsReceipt.approvedBy': userId,
          'goodsReceipt.approvedAt': now,
        },
        historyEntry('approved', userId),
        session
      );

      let movementsApplied = false;
      try {
        if (movements.length) {
          await applyStockMovements(companyId, movements, { session });
          movementsApplied = true;
        }

        const acceptedItems = approved.items.filter((row) => row.quantity > 0);
        if (acceptedItems.length) {
          const lots = acceptedItems.map((row, index) => ({
            company: approved.company,
            branch: approved.branch || null,
            warehouse: row.warehouse,
            stockItem: row.stockItem,
            lotNumber:
              String(row.lotNumber || '').trim() ||
              `${approved.voucherNumber}-${String(index + 1).padStart(2, '0')}`,
            receivedDate: approved.date || now,
            manufactureDate: row.manufactureDate || null,
            expiryDate: row.expiryDate || null,
            initialQty: row.quantity,
            remainingQty: row.quantity,
            unitCost: Number(row.rate || 0),
            sourceType: 'GRN',
            sourceDocId: approved._id,
            sourceRefId: approved.sourceRefId ? `${approved.sourceRefId}:${String(row._id || index + 1)}` : null,
            status: 'active',
            createdBy: userId || null,
            updatedBy: userId || null,
          }));
          await StockBatchLot.insertMany(lots, session ? { session } : {});
        }
      } catch (err) {
        if (!session) {
          if (movementsApplied) {
            await removeStockMovements({ company: companyId, inventoryVoucher: approved._id });
          }
          await StockBatchLot.deleteMany({ company: companyId, sourceType: 'GRN', sourceDocId: approved._id });
          await undoApproval(receipt._id);
        }
        throw err;
      }

      return approved;
    });

    await writeAudit('GRN_APPROVED', updated, userId, { from: 'pending_approval' });
    return getGoodsReceipt(companyId, receipt._id, userId);
  });
}

export async function rejectGoodsReceipt(companyId, id, reasonText, userId = null) {
  const reason = readReason(reasonText, 'Rejection reason');
  return withCompanyBooksLock(companyId, async () => {
    const receipt = await loadReceipt(companyId, id);
    assertPendingAndNotMaker(receipt, userId, 'rejected');
    const updated = await moveStatus(
      receipt,
      'pending_approval',
      {
        status: 'rejected',
        updatedBy: userId,
        'goodsReceipt.rejectedBy': userId,
        'goodsReceipt.rejectedAt': new Date(),
        'goodsReceipt.rejectionReason': reason,
      },
      historyEntry('rejected', userId, reason)
    );
    await writeAudit('GRN_REJECTED', updated, userId, { from: 'pending_approval', reason });
    return getGoodsReceipt(companyId, receipt._id, userId);
  });
}

export async function cancelGoodsReceipt(companyId, id, reasonText, userId = null, { canCancelApproved = false } = {}) {
  const reason = readReason(reasonText, 'Cancellation reason');
  return withCompanyBooksLock(companyId, async () => {
    const receipt = await loadReceipt(companyId, id);
    const from = receipt.status;
    if (from === 'cancelled') throw grnError('This GRN is already cancelled.', 409, 'INVALID_GRN_STATUS');

    const movements = { company: receipt.company, inventoryVoucher: receipt._id };
    let lots = [];
    if (from === 'posted') {
      if (!canCancelApproved) {
        throw grnError('An approved GRN can be cancelled only by a user who can approve GRNs.', 403, 'FORBIDDEN');
      }
      await assertStockSufficient(companyId, [], {
        excludeMovements: { inventoryVoucher: receipt._id },
        action: 'This GRN cannot be cancelled.',
      });
      lots = await StockBatchLot.find({
        company: receipt.company,
        sourceType: 'GRN',
        sourceDocId: receipt._id,
      }).lean();
      const consumedLot = lots.find(
        (lot) => lot.status !== 'cancelled' && Number(lot.remainingQty) !== Number(lot.initialQty)
      );
      if (consumedLot) {
        throw grnError(
          `This GRN cannot be cancelled because batch/lot "${consumedLot.lotNumber}" has already been consumed.`,
          400,
          'LOT_ALREADY_CONSUMED'
        );
      }
      await releaseInventoryVoucherLinks(companyId, receipt._id, reason, userId);
    }

    const updated = await moveStatus(
      receipt,
      from,
      {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelReason: reason,
        updatedBy: userId,
        'goodsReceipt.cancelledBy': userId,
      },
      historyEntry('cancelled', userId, reason)
    );
    if (from === 'posted') {
      const previousLotStates = lots.map((lot) => ({
        _id: lot._id,
        status: lot.status,
        remainingQty: lot.remainingQty,
        updatedBy: lot.updatedBy,
      }));
      try {
        if (lots.length > 0) {
          await StockBatchLot.updateMany(
            {
              company: receipt.company,
              sourceType: 'GRN',
              sourceDocId: updated._id,
              status: { $ne: 'cancelled' },
            },
            {
              $set: {
                status: 'cancelled',
                remainingQty: 0,
                updatedBy: userId || null,
              },
            }
          );
        }
        await cancelStockMovements(movements);
      } catch (err) {
        if (previousLotStates.length > 0) {
          await Promise.all(
            previousLotStates.map((prev) =>
              StockBatchLot.updateOne(
                { _id: prev._id },
                {
                  $set: {
                    status: prev.status,
                    remainingQty: prev.remainingQty,
                    updatedBy: prev.updatedBy || null,
                  },
                }
              )
            )
          );
        }
        await InventoryVoucher.updateOne(
          { _id: updated._id, status: 'cancelled' },
          {
            $set: { status: from, cancelledAt: null, cancelReason: '', 'goodsReceipt.cancelledBy': null },
            $pop: { 'goodsReceipt.history': 1 },
          }
        );
        throw err;
      }
    }

    await writeAudit('GRN_CANCELLED', updated, userId, { from, reason });
    return getGoodsReceipt(companyId, receipt._id, userId);
  });
}

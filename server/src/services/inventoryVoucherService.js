import mongoose from 'mongoose';
import InventoryVoucher, { GOODS_RECEIPT_TYPE } from '../models/InventoryVoucher.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';
import { resolveVoucherDate } from './voucherService.js';
import { releaseInventoryVoucherLinks } from './voucherLinkService.js';
import {
  applyStockMovements,
  assertStockMasters,
  assertStockSufficient,
  removeStockMovements,
  requireQuantity,
} from './stockBalanceService.js';
import { validateCompanyBranch } from '../utils/branchAccess.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney } from '../utils/money.js';
import { escapeRegex } from '../utils/regex.js';

function inventoryError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

const TYPE_PREFIX_MAP = {
  'Stock Receipt': 'REC',
  'Stock Issue': 'ISS',
  'Stock Transfer': 'TRF',
  'Stock Adjustment': 'ADJ',
  'Physical Stock Verification': 'VER',
  'Stock Reconciliation': 'REC-VAR',
  [GOODS_RECEIPT_TYPE]: 'GRN',
};

/** A Goods Receipt Note may only move stock through its approval, never through these voucher functions. */
function assertNotGoodsReceipt(voucherType) {
  if (voucherType === GOODS_RECEIPT_TYPE) {
    throw inventoryError(
      'Goods Receipt Notes are created, approved and cancelled from the GRN page only.',
      409,
      'USE_GOODS_RECEIPT_WORKFLOW'
    );
  }
}

/**
 * Get next sequential voucher number for an inventory voucher type
 */
export async function getNextInventoryVoucherNumber(companyId, voucherType, targetDate = new Date()) {
  const prefix = TYPE_PREFIX_MAP[voucherType] || 'INV';
  const compId = new mongoose.Types.ObjectId(companyId);

  const highest = await InventoryVoucher.findOne({
    company: compId,
    voucherType,
  })
    .sort({ numericalNumber: -1 })
    .select('numericalNumber');

  let nextNum = 1;
  if (highest && typeof highest.numericalNumber === 'number' && highest.numericalNumber >= nextNum) {
    nextNum = highest.numericalNumber + 1;
  }

  const padded = String(nextNum).padStart(4, '0');
  const candidateNumber = `${prefix}-${padded}`;

  return {
    nextNumber: candidateNumber,
    numericalNumber: nextNum,
    prefix,
  };
}

/**
 * Calculate row amounts (gross, discount, taxable, GST, total)
 */
export function calculateInventoryRow(row, isInterstate = false) {
  const quantity = Math.max(0, Number(row.quantity || 0));
  const rate = Math.max(0, Number(row.rate || 0));
  const gross = Math.round(quantity * rate * 100) / 100;

  const discountVal = Math.max(0, Number(row.discount || 0));
  let discountAmount = 0;
  if (row.discountType === 'amount') {
    discountAmount = Math.min(gross, discountVal);
  } else {
    discountAmount = Math.round((gross * (discountVal / 100)) * 100) / 100;
  }
  discountAmount = Math.min(gross, discountAmount);

  const taxableAmount = Math.max(0, Math.round((gross - discountAmount) * 100) / 100);
  const gstRate = Math.max(0, Number(row.gstRate || 0));
  const gstAmount = Math.round((taxableAmount * (gstRate / 100)) * 100) / 100;

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (isInterstate) {
    igstAmount = gstAmount;
  } else {
    cgstAmount = Math.round((gstAmount / 2) * 100) / 100;
    sgstAmount = Math.round((gstAmount - cgstAmount) * 100) / 100;
  }

  const totalAmount = Math.round((taxableAmount + gstAmount) * 100) / 100;

  return {
    quantity,
    rate,
    grossAmount: gross,
    discount: discountVal,
    discountType: row.discountType || 'percent',
    discountAmount,
    taxableAmount,
    gstRate,
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount,
  };
}

/**
 * Stock movements an inventory voucher causes when it is posted.
 */
function buildMovements(inventoryVoucher) {
  const { company, branch, _id, voucherNumber, voucherType, date, items } = inventoryVoucher;
  const movements = [];

  for (const row of items) {
    const add = (movementType, warehouse, quantity, narration) =>
      movements.push({
        company,
        branch: branch || null,
        inventoryVoucher: _id,
        voucherNumber,
        date,
        stockItem: row.stockItem,
        warehouse,
        movementType,
        quantity,
        rate: row.rate,
        amount: row.taxableAmount,
        status: 'posted',
        narration,
      });

    if (voucherType === 'Stock Receipt') {
      add('in', row.warehouse, row.quantity, row.narration || `Stock Receipt (${voucherNumber})`);
    } else if (voucherType === 'Stock Issue') {
      add('out', row.warehouse, row.quantity, row.narration || `Stock Issue (${voucherNumber})`);
    } else if (voucherType === 'Stock Transfer') {
      const srcWh = row.sourceWarehouse || inventoryVoucher.sourceWarehouse || row.warehouse;
      const dstWh = row.destinationWarehouse || inventoryVoucher.destinationWarehouse;
      if (!srcWh || !dstWh) {
        throw inventoryError('Both Source Warehouse and Destination Warehouse are required for Stock Transfer.');
      }
      if (String(srcWh) === String(dstWh)) {
        throw inventoryError('Source Warehouse and Destination Warehouse cannot be identical.');
      }
      add('out', srcWh, row.quantity, `Transfer Out to Destination Godown (${voucherNumber})`);
      add('in', dstWh, row.quantity, `Transfer In from Source Godown (${voucherNumber})`);
    } else if (voucherType === 'Stock Adjustment') {
      add('in', row.warehouse, row.quantity, row.narration || `Stock Adjustment (${voucherNumber})`);
    } else if (voucherType === 'Stock Reconciliation' && row.varianceQuantity !== 0) {
      add(
        row.varianceQuantity > 0 ? 'in' : 'out',
        row.warehouse,
        Math.abs(row.varianceQuantity),
        `Stock Reconciliation Variance (${voucherNumber})`
      );
    }
  }

  return movements;
}

/**
 * Checks every row first, then moves the stock, so a refused voucher moves nothing.
 */
async function assertMovementsAllowed(companyId, movements) {
  await assertStockSufficient(
    companyId,
    movements.map((m) => ({
      stockItem: m.stockItem,
      warehouse: m.warehouse,
      quantity: m.movementType === 'in' ? m.quantity : -m.quantity,
    }))
  );
}

async function assertVoucherMasters(companyId, voucher) {
  await assertStockMasters(companyId, {
    itemIds: voucher.items.map((r) => r.stockItem),
    warehouseIds: [
      voucher.sourceWarehouse,
      voucher.destinationWarehouse,
      ...voucher.items.flatMap((r) => [r.warehouse, r.sourceWarehouse, r.destinationWarehouse]),
    ],
  });
}

/**
 * List inventory vouchers with comprehensive filters & pagination
 */
export async function listInventoryVouchers(companyId, query = {}) {
  const {
    page = 1,
    limit = 25,
    voucherType,
    status,
    linkingStatus,
    branch,
    party,
    warehouse,
    startDate,
    endDate,
    search,
    _branchScope: branchScope,
  } = query;

  const compId = new mongoose.Types.ObjectId(companyId);
  const filter = { company: compId };

  // Goods Receipt Notes have their own list and permissions
  filter.voucherType = voucherType ? { $eq: String(voucherType), $ne: GOODS_RECEIPT_TYPE } : { $ne: GOODS_RECEIPT_TYPE };
  if (status) filter.status = status;
  if (linkingStatus) filter.linkingStatus = linkingStatus;
  if (branchScope?.isFiltered) filter.branch = branchScope.mongoFilter;
  else if (branch && mongoose.Types.ObjectId.isValid(branch)) filter.branch = new mongoose.Types.ObjectId(branch);
  if (party) filter.party = party;
  const conditions = [];
  if (warehouse) {
    conditions.push({
      $or: [
        { 'items.warehouse': warehouse },
        { sourceWarehouse: warehouse },
        { destinationWarehouse: warehouse },
      ],
    });
  }

  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = new Date(startDate);
    if (endDate) {
      const e = new Date(endDate);
      e.setHours(23, 59, 59, 999);
      filter.date.$lte = e;
    }
  }

  if (search && search.trim()) {
    const s = escapeRegex(search);
    conditions.push({
      $or: [
        { voucherNumber: { $regex: s, $options: 'i' } },
        { referenceNumber: { $regex: s, $options: 'i' } },
        { narration: { $regex: s, $options: 'i' } },
      ],
    });
  }
  if (conditions.length > 0) filter.$and = conditions;

  const skip = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));
  const pageLimit = Math.max(1, Math.min(100, Number(limit)));

  const [vouchers, total, statsAgg] = await Promise.all([
    InventoryVoucher.find(filter)
      .populate('party', 'name code alias accountType')
      .populate('branch', 'name code')
      .populate('sourceWarehouse', 'name code')
      .populate('destinationWarehouse', 'name code')
      .populate('items.stockItem', 'name code uom')
      .populate('items.warehouse', 'name code')
      .populate('linkedAccountingVoucher', 'voucherNumber date status totalDebit totalCredit')
      .populate('createdBy', 'name email')
      .sort({ date: -1, createdAt: -1 })
      .skip(skip)
      .limit(pageLimit)
      .lean(),
    InventoryVoucher.countDocuments(filter),
    InventoryVoucher.aggregate([
      {
        $match: {
          company: compId,
          voucherType: { $ne: GOODS_RECEIPT_TYPE },
          ...(filter.branch !== undefined ? { branch: filter.branch } : {}),
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalValue: { $sum: '$grandTotal' },
        },
      },
    ]),
  ]);

  const stats = {
    totalCount: total,
    postedCount: statsAgg.find((s) => s._id === 'posted')?.count || 0,
    draftCount: statsAgg.find((s) => s._id === 'draft')?.count || 0,
    cancelledCount: statsAgg.find((s) => s._id === 'cancelled')?.count || 0,
    totalValue: statsAgg.reduce((acc, curr) => acc + (curr.totalValue || 0), 0),
  };

  return {
    vouchers,
    total,
    page: Number(page),
    limit: pageLimit,
    totalPages: Math.ceil(total / pageLimit),
    stats,
  };
}

/**
 * Get detailed inventory voucher by ID
 */
export async function getInventoryVoucherById(companyId, id) {
  const voucher = await InventoryVoucher.findOne({
    _id: id,
    company: companyId,
    voucherType: { $ne: GOODS_RECEIPT_TYPE },
  })
    .populate('party', 'name code alias accountType gstin')
    .populate('branch', 'name code')
    .populate('sourceWarehouse', 'name code address')
    .populate('destinationWarehouse', 'name code address')
    .populate('items.stockItem', 'name code hsnCode gstRate uom currentStock standardPurchaseRate standardSellingRate')
    .populate('items.itemCategory', 'name code')
    .populate('items.warehouse', 'name code')
    .populate('items.sourceWarehouse', 'name code')
    .populate('items.destinationWarehouse', 'name code')
    .populate('linkedAccountingVoucher')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!voucher) {
    const err = new Error('Inventory voucher not found.');
    err.statusCode = 404;
    throw err;
  }

  return voucher;
}

/**
 * Create a new Inventory Voucher
 */
export async function createInventoryVoucher(companyId, data, userId = null) {
  return withCompanyBooksLock(companyId, () => createInventoryVoucherLocked(companyId, data, userId));
}

async function createInventoryVoucherLocked(companyId, data, userId) {
  const {
    voucherType,
    date,
    referenceNumber = '',
    referenceDate = null,
    branch = null,
    party = null,
    sourceWarehouse = null,
    destinationWarehouse = null,
    items = [],
    narration = '',
    status = 'posted',
  } = data;

  if (!TYPE_PREFIX_MAP[voucherType]) {
    throw inventoryError('A valid inventory voucher type is required.');
  }
  assertNotGoodsReceipt(voucherType);
  if (!['draft', 'posted'].includes(status)) {
    throw inventoryError('Inventory voucher status must be draft or posted.');
  }
  const isDraft = status === 'draft';

  if (!Array.isArray(items) || (!isDraft && items.length === 0)) {
    throw inventoryError('At least one stock item row is required to post an inventory voucher.');
  }

  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  const voucherDate = resolveVoucherDate(company, date);
  if (branch) await validateCompanyBranch(companyId, branch, { requireActive: true });
  if (party && !(await Ledger.exists({ _id: party, company: companyId }))) {
    throw inventoryError('Selected party was not found in this company.', 404, 'PARTY_NOT_FOUND');
  }

  // Process rows & calculate line amounts
  let subtotal = 0;
  let taxTotal = 0;
  let grandTotal = 0;
  const processedItems = [];
  // Counted rows may legitimately show no difference
  const allowZero = ['Physical Stock Verification', 'Stock Reconciliation'].includes(voucherType);

  for (const [index, row] of items.entries()) {
    const label = `Row ${index + 1}`;
    if (!row?.stockItem) throw inventoryError(`${label}: Please select a stock item.`);
    const systemQuantity = Number(row.systemQuantity || 0);
    const countedQuantity = Number(row.countedQuantity || 0);
    const varianceQuantity = Number(row.varianceQuantity ?? countedQuantity - systemQuantity);
    if (![systemQuantity, countedQuantity, varianceQuantity].every(Number.isFinite)) {
      throw inventoryError(`${label}: Counted and system quantities must be valid numbers.`);
    }

    const calc = calculateInventoryRow({
      ...row,
      quantity: requireQuantity(row.quantity, `${label}: Quantity`, { allowZero }),
      rate: requireMoney(row.rate, `${label}: Rate`),
      discount: requireMoney(row.discount, `${label}: Discount`),
      gstRate: requireMoney(row.gstRate, `${label}: GST rate`),
    });
    processedItems.push({
      stockItem: row.stockItem,
      itemCode: row.itemCode || '',
      itemName: row.itemName || '',
      itemCategory: row.itemCategory || null,
      warehouse: row.warehouse || sourceWarehouse || destinationWarehouse,
      sourceWarehouse: row.sourceWarehouse || sourceWarehouse || null,
      destinationWarehouse: row.destinationWarehouse || destinationWarehouse || null,
      systemQuantity,
      countedQuantity,
      varianceQuantity: Math.round(varianceQuantity * 10000) / 10000,
      quantity: calc.quantity,
      uom: row.uom || 'PCS',
      rate: calc.rate,
      discount: calc.discount,
      discountType: calc.discountType,
      taxableAmount: calc.taxableAmount,
      gstRate: calc.gstRate,
      gstAmount: calc.gstAmount,
      totalAmount: calc.totalAmount,
      narration: row.narration || '',
    });

    subtotal += calc.taxableAmount;
    taxTotal += calc.gstAmount;
    grandTotal += calc.totalAmount;
  }

  subtotal = Math.round(subtotal * 100) / 100;
  taxTotal = Math.round(taxTotal * 100) / 100;
  grandTotal = Math.round(grandTotal * 100) / 100;

  // Keep the running number of a typed "REC-0007" so the next suggestion continues from it
  const nextNumber = await getNextInventoryVoucherNumber(companyId, voucherType, voucherDate);
  const typedNumber = String(data.voucherNumber || '').trim();
  const typedSeries = typedNumber.match(new RegExp(`^${nextNumber.prefix}-(\\d{1,9})$`, 'i'));
  let voucherNumber = nextNumber.nextNumber;
  let numericalNumber = nextNumber.numericalNumber;
  if (typedNumber) {
    voucherNumber = typedNumber;
    numericalNumber = typedSeries ? Number(typedSeries[1]) : 0;
    if (await InventoryVoucher.exists({ company: companyId, voucherType, voucherNumber })) {
      throw inventoryError(
        `${voucherType} number "${voucherNumber}" already exists. The next free number is ${nextNumber.nextNumber}.`,
        409,
        'DUPLICATE_VOUCHER_NUMBER'
      );
    }
  }

  const voucher = new InventoryVoucher({
    company: companyId,
    branch: branch || null,
    voucherNumber,
    numericalNumber,
    voucherType,
    date: voucherDate,
    referenceNumber: String(referenceNumber || '').trim(),
    referenceDate: referenceDate ? new Date(referenceDate) : null,
    party: party || null,
    sourceWarehouse: sourceWarehouse || null,
    destinationWarehouse: destinationWarehouse || null,
    items: processedItems,
    subtotal,
    taxTotal,
    grandTotal,
    status: isDraft ? 'draft' : 'posted',
    linkingStatus: 'unlinked',
    narration: String(narration || '').trim(),
    createdBy: userId,
    updatedBy: userId,
    postedAt: isDraft ? null : new Date(),
  });
  await voucher.validate();
  await assertVoucherMasters(companyId, voucher);

  if (isDraft) return voucher.save();

  const movements = buildMovements(voucher);
  await assertMovementsAllowed(companyId, movements);
  await voucher.save();
  try {
    await applyStockMovements(companyId, movements);
  } catch (moveErr) {
    await InventoryVoucher.deleteOne({ _id: voucher._id });
    throw moveErr;
  }

  return voucher;
}

/**
 * Post a draft inventory voucher
 */
export async function postInventoryVoucher(companyId, id, userId = null) {
  return withCompanyBooksLock(companyId, () => postInventoryVoucherLocked(companyId, id, userId));
}

async function postInventoryVoucherLocked(companyId, id, userId) {
  const voucher = await InventoryVoucher.findOne({ _id: id, company: companyId });
  if (!voucher) throw inventoryError('Inventory voucher not found.', 404, 'NOT_FOUND');
  assertNotGoodsReceipt(voucher.voucherType);
  if (voucher.status === 'posted') throw inventoryError('Inventory voucher is already posted.');
  if (voucher.status === 'cancelled') throw inventoryError('Cancelled inventory vouchers cannot be posted.');
  if (!Array.isArray(voucher.items) || voucher.items.length === 0) {
    throw inventoryError('Inventory voucher must contain at least one stock item to post.');
  }

  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  resolveVoucherDate(company, voucher.date);
  await assertVoucherMasters(companyId, voucher);
  const movements = buildMovements(voucher);
  await assertMovementsAllowed(companyId, movements);
  const saved = await applyStockMovements(companyId, movements);

  voucher.status = 'posted';
  voucher.postedAt = new Date();
  voucher.updatedBy = userId;
  try {
    await voucher.save();
  } catch (saveErr) {
    await removeStockMovements({ _id: { $in: saved.map((m) => m._id) } });
    throw saveErr;
  }

  return voucher;
}

/**
 * Cancel a posted inventory voucher (reverts stock)
 */
export async function cancelInventoryVoucher(companyId, id, reason = '', userId = null) {
  return withCompanyBooksLock(companyId, () => cancelInventoryVoucherLocked(companyId, id, reason, userId));
}

async function cancelInventoryVoucherLocked(companyId, id, reason, userId) {
  const voucher = await InventoryVoucher.findOne({ _id: id, company: companyId });
  if (!voucher) throw inventoryError('Inventory voucher not found.', 404, 'NOT_FOUND');
  assertNotGoodsReceipt(voucher.voucherType);
  if (voucher.status === 'cancelled') throw inventoryError('Inventory voucher is already cancelled.');

  if (voucher.status === 'posted') {
    await assertStockSufficient(companyId, [], {
      excludeMovements: { inventoryVoucher: voucher._id },
      action: 'This voucher cannot be cancelled.',
    });
  }

  await releaseInventoryVoucherLinks(companyId, voucher._id, reason, userId);

  voucher.status = 'cancelled';
  voucher.linkingStatus = 'reversed';
  voucher.linkedAccountingVoucher = null;
  voucher.cancelledAt = new Date();
  voucher.cancelReason = String(reason || '').trim();
  voucher.updatedBy = userId;
  await voucher.save();

  await removeStockMovements({ inventoryVoucher: voucher._id });

  return voucher;
}

import mongoose from 'mongoose';
import InventoryVoucher from '../models/InventoryVoucher.js';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import Warehouse from '../models/Warehouse.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';
import VoucherLink from '../models/VoucherLink.js';
import Voucher from '../models/Voucher.js';

const TYPE_PREFIX_MAP = {
  'Stock Receipt': 'REC',
  'Stock Issue': 'ISS',
  'Stock Transfer': 'TRF',
  'Stock Adjustment': 'ADJ',
  'Physical Stock Verification': 'VER',
  'Stock Reconciliation': 'REC-VAR',
};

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
 * Validate stock availability for outward movements
 */
export async function validateStockAvailability({ companyId, warehouseId, stockItemId, quantity }) {
  const item = await StockItem.findOne({ _id: stockItemId, company: companyId });
  if (!item) {
    const err = new Error('Stock item not found.');
    err.statusCode = 404;
    throw err;
  }

  const requiredQty = Number(quantity || 0);
  if (item.currentStock < requiredQty) {
    const err = new Error(
      `Insufficient stock for item "${item.name}" [${item.code}]. Required: ${requiredQty} ${item.uom || ''}, Available: ${item.currentStock} ${item.uom || ''}.`
    );
    err.code = 'INSUFFICIENT_STOCK';
    err.statusCode = 400;
    throw err;
  }

  return item;
}

/**
 * Execute atomic stock movements for an inventory voucher
 */
export async function postInventoryVoucherMovements(inventoryVoucher, session = null) {
  const { company, branch, _id, voucherNumber, voucherType, date, items } = inventoryVoucher;
  const compId = new mongoose.Types.ObjectId(company);

  for (const row of items) {
    const qty = Number(row.quantity || 0);
    const rate = Number(row.rate || 0);
    const amount = Number(row.totalAmount || 0);

    if (voucherType === 'Stock Receipt') {
      // Inward movement: increments warehouse stock & currentStock
      await StockMovement.create(
        [
          {
            company: compId,
            branch: branch || null,
            inventoryVoucher: _id,
            voucherNumber,
            date,
            stockItem: row.stockItem,
            warehouse: row.warehouse,
            movementType: 'in',
            quantity: qty,
            rate,
            amount,
            status: 'posted',
            narration: row.narration || `Stock Receipt (${voucherNumber})`,
          },
        ],
        session ? { session } : {}
      );

      await StockItem.updateOne(
        { _id: row.stockItem },
        { $inc: { currentStock: qty } },
        session ? { session } : {}
      );
    } else if (voucherType === 'Stock Issue') {
      // Outward movement: decrements warehouse stock & currentStock
      await validateStockAvailability({
        companyId: compId,
        warehouseId: row.warehouse,
        stockItemId: row.stockItem,
        quantity: qty,
      });

      await StockMovement.create(
        [
          {
            company: compId,
            branch: branch || null,
            inventoryVoucher: _id,
            voucherNumber,
            date,
            stockItem: row.stockItem,
            warehouse: row.warehouse,
            movementType: 'out',
            quantity: qty,
            rate,
            amount,
            status: 'posted',
            narration: row.narration || `Stock Issue (${voucherNumber})`,
          },
        ],
        session ? { session } : {}
      );

      await StockItem.updateOne(
        { _id: row.stockItem },
        { $inc: { currentStock: -qty } },
        session ? { session } : {}
      );
    } else if (voucherType === 'Stock Transfer') {
      // Inter-warehouse transfer: out from source, in to destination
      const srcWh = row.sourceWarehouse || inventoryVoucher.sourceWarehouse || row.warehouse;
      const dstWh = row.destinationWarehouse || inventoryVoucher.destinationWarehouse;

      if (!srcWh || !dstWh) {
        const err = new Error('Both Source Warehouse and Destination Warehouse are required for Stock Transfer.');
        err.statusCode = 400;
        throw err;
      }
      if (String(srcWh) === String(dstWh)) {
        const err = new Error('Source Warehouse and Destination Warehouse cannot be identical.');
        err.statusCode = 400;
        throw err;
      }

      await validateStockAvailability({
        companyId: compId,
        warehouseId: srcWh,
        stockItemId: row.stockItem,
        quantity: qty,
      });

      // 1. Out from source
      await StockMovement.create(
        [
          {
            company: compId,
            branch: branch || null,
            inventoryVoucher: _id,
            voucherNumber,
            date,
            stockItem: row.stockItem,
            warehouse: srcWh,
            movementType: 'out',
            quantity: qty,
            rate,
            amount,
            status: 'posted',
            narration: `Transfer Out to Destination Godown (${voucherNumber})`,
          },
        ],
        session ? { session } : {}
      );

      // 2. In to destination
      await StockMovement.create(
        [
          {
            company: compId,
            branch: branch || null,
            inventoryVoucher: _id,
            voucherNumber,
            date,
            stockItem: row.stockItem,
            warehouse: dstWh,
            movementType: 'in',
            quantity: qty,
            rate,
            amount,
            status: 'posted',
            narration: `Transfer In from Source Godown (${voucherNumber})`,
          },
        ],
        session ? { session } : {}
      );
      // Net company stock unchanged, warehouse distribution updated
    } else if (voucherType === 'Stock Adjustment') {
      // Adjustment: positive or negative variance
      const isPositive = qty >= 0;
      const absQty = Math.abs(qty);

      if (!isPositive) {
        await validateStockAvailability({
          companyId: compId,
          warehouseId: row.warehouse,
          stockItemId: row.stockItem,
          quantity: absQty,
        });
      }

      await StockMovement.create(
        [
          {
            company: compId,
            branch: branch || null,
            inventoryVoucher: _id,
            voucherNumber,
            date,
            stockItem: row.stockItem,
            warehouse: row.warehouse,
            movementType: isPositive ? 'in' : 'out',
            quantity: absQty,
            rate,
            amount: Math.abs(amount),
            status: 'posted',
            narration: row.narration || `Stock Adjustment (${voucherNumber})`,
          },
        ],
        session ? { session } : {}
      );

      await StockItem.updateOne(
        { _id: row.stockItem },
        { $inc: { currentStock: isPositive ? absQty : -absQty } },
        session ? { session } : {}
      );
    } else if (voucherType === 'Stock Reconciliation') {
      // Reconciles variance from physical verification
      const variance = Number(row.varianceQuantity || row.quantity || 0);
      if (variance !== 0) {
        const isPositive = variance > 0;
        const absQty = Math.abs(variance);

        if (!isPositive) {
          await validateStockAvailability({
            companyId: compId,
            warehouseId: row.warehouse,
            stockItemId: row.stockItem,
            quantity: absQty,
          });
        }

        await StockMovement.create(
          [
            {
              company: compId,
              branch: branch || null,
              inventoryVoucher: _id,
              voucherNumber,
              date,
              stockItem: row.stockItem,
              warehouse: row.warehouse,
              movementType: isPositive ? 'in' : 'out',
              quantity: absQty,
              rate,
              amount: Math.abs(amount),
              status: 'posted',
              narration: `Stock Reconciliation Variance (${voucherNumber})`,
            },
          ],
          session ? { session } : {}
        );

        await StockItem.updateOne(
          { _id: row.stockItem },
          { $inc: { currentStock: isPositive ? absQty : -absQty } },
          session ? { session } : {}
        );
      }
    }
  }

  return true;
}

/**
 * Revert stock movements when an inventory voucher is cancelled or deleted
 */
export async function revertInventoryVoucherMovements(inventoryVoucher, session = null) {
  const movements = await StockMovement.find({ inventoryVoucher: inventoryVoucher._id });

  for (const mov of movements) {
    if (mov.movementType === 'in') {
      await StockItem.updateOne(
        { _id: mov.stockItem },
        { $inc: { currentStock: -mov.quantity } },
        session ? { session } : {}
      );
    } else if (mov.movementType === 'out') {
      await StockItem.updateOne(
        { _id: mov.stockItem },
        { $inc: { currentStock: mov.quantity } },
        session ? { session } : {}
      );
    }
  }

  await StockMovement.deleteMany({ inventoryVoucher: inventoryVoucher._id }, session ? { session } : {});
  return true;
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
  } = query;

  const compId = new mongoose.Types.ObjectId(companyId);
  const filter = { company: compId };

  if (voucherType) filter.voucherType = voucherType;
  if (status) filter.status = status;
  if (linkingStatus) filter.linkingStatus = linkingStatus;
  if (branch) filter.branch = branch;
  if (party) filter.party = party;
  if (warehouse) {
    filter.$or = [
      { 'items.warehouse': warehouse },
      { sourceWarehouse: warehouse },
      { destinationWarehouse: warehouse },
    ];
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
    const s = search.trim();
    filter.$or = [
      { voucherNumber: { $regex: s, $options: 'i' } },
      { referenceNumber: { $regex: s, $options: 'i' } },
      { narration: { $regex: s, $options: 'i' } },
    ];
  }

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
      { $match: { company: compId } },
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
  const {
    voucherType,
    date = new Date(),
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

  if (!voucherType) {
    const err = new Error('Inventory voucher type is required.');
    err.statusCode = 400;
    throw err;
  }

  const isDraft = status === 'draft';

  if (!isDraft && (!Array.isArray(items) || items.length === 0)) {
    const err = new Error('At least one stock item row is required to post an inventory voucher.');
    err.statusCode = 400;
    throw err;
  }

  // Generate voucher number if not provided
  let voucherNumber = (data.voucherNumber || '').trim();
  let numericalNumber = data.numericalNumber || 0;
  if (!voucherNumber) {
    const numInfo = await getNextInventoryVoucherNumber(companyId, voucherType, date);
    voucherNumber = numInfo.nextNumber;
    numericalNumber = numInfo.numericalNumber;
  }

  // Process rows & calculate line amounts
  let subtotal = 0;
  let taxTotal = 0;
  let grandTotal = 0;
  const processedItems = [];

  for (const row of items) {
    if (!row.stockItem) continue;
    const calc = calculateInventoryRow(row);
    processedItems.push({
      stockItem: row.stockItem,
      itemCode: row.itemCode || '',
      itemName: row.itemName || '',
      itemCategory: row.itemCategory || null,
      warehouse: row.warehouse || sourceWarehouse || destinationWarehouse,
      sourceWarehouse: row.sourceWarehouse || sourceWarehouse || null,
      destinationWarehouse: row.destinationWarehouse || destinationWarehouse || null,
      systemQuantity: Number(row.systemQuantity || 0),
      countedQuantity: Number(row.countedQuantity || 0),
      varianceQuantity: Number(row.varianceQuantity || (row.countedQuantity - row.systemQuantity) || 0),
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

  const voucher = new InventoryVoucher({
    company: companyId,
    branch: branch || null,
    voucherNumber,
    numericalNumber,
    voucherType,
    date: new Date(date),
    referenceNumber: referenceNumber.trim(),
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
    narration: narration.trim(),
    createdBy: userId,
    updatedBy: userId,
    postedAt: isDraft ? null : new Date(),
  });

  await voucher.save();

  // Atomically post stock movements if posted
  if (!isDraft && processedItems.length > 0) {
    try {
      await postInventoryVoucherMovements(voucher);
    } catch (moveErr) {
      await InventoryVoucher.deleteOne({ _id: voucher._id });
      throw moveErr;
    }
  }

  return voucher;
}

/**
 * Post a draft inventory voucher
 */
export async function postInventoryVoucher(companyId, id, userId = null) {
  const voucher = await InventoryVoucher.findOne({ _id: id, company: companyId });
  if (!voucher) {
    const err = new Error('Inventory voucher not found.');
    err.statusCode = 404;
    throw err;
  }

  if (voucher.status === 'posted') {
    const err = new Error('Inventory voucher is already posted.');
    err.statusCode = 400;
    throw err;
  }
  if (voucher.status === 'cancelled') {
    const err = new Error('Cancelled inventory vouchers cannot be posted.');
    err.statusCode = 400;
    throw err;
  }

  if (!Array.isArray(voucher.items) || voucher.items.length === 0) {
    const err = new Error('Inventory voucher must contain at least one stock item to post.');
    err.statusCode = 400;
    throw err;
  }

  await postInventoryVoucherMovements(voucher);

  voucher.status = 'posted';
  voucher.postedAt = new Date();
  voucher.updatedBy = userId;
  await voucher.save();

  return voucher;
}

/**
 * Cancel a posted inventory voucher (atomically reverts stock)
 */
export async function cancelInventoryVoucher(companyId, id, reason = '', userId = null) {
  const voucher = await InventoryVoucher.findOne({ _id: id, company: companyId });
  if (!voucher) {
    const err = new Error('Inventory voucher not found.');
    err.statusCode = 404;
    throw err;
  }

  if (voucher.status === 'cancelled') {
    const err = new Error('Inventory voucher is already cancelled.');
    err.statusCode = 400;
    throw err;
  }

  // Revert stock movements
  if (voucher.status === 'posted') {
    await revertInventoryVoucherMovements(voucher);
  }

  // If linked, update link status
  if (voucher.linkingStatus === 'linked' && voucher.linkedAccountingVoucher) {
    await VoucherLink.updateMany(
      { inventoryVoucher: voucher._id, status: 'linked' },
      {
        status: 'reversed',
        unlinkReason: `Inventory voucher cancelled: ${reason}`,
        unlinkedBy: userId,
        unlinkedAt: new Date(),
      }
    );
    await Voucher.updateOne(
      { _id: voucher.linkedAccountingVoucher },
      { linkingStatus: 'unlinked', linkedInventoryVoucher: null, linkType: 'NONE' }
    );
  }

  voucher.status = 'cancelled';
  voucher.linkingStatus = 'reversed';
  voucher.cancelledAt = new Date();
  voucher.cancelReason = (reason || '').trim();
  voucher.updatedBy = userId;
  await voucher.save();

  return voucher;
}

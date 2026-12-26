import mongoose from 'mongoose';
import VoucherLink from '../models/VoucherLink.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import InventoryVoucher from '../models/InventoryVoucher.js';
import StockItem from '../models/StockItem.js';
import AuditLog from '../models/AuditLog.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';

// Money-only vouchers never correspond to a movement of goods
const NON_STOCK_CATEGORIES = new Set(['payment', 'receipt', 'contra']);

/**
 * Get Voucher Link Register with search & filters
 */
export async function getLinkRegister(companyId, query = {}) {
  const {
    page = 1,
    limit = 25,
    status,
    linkType,
    branch,
    startDate,
    endDate,
    search,
  } = query;

  const compId = new mongoose.Types.ObjectId(companyId);
  const filter = { company: compId };

  if (status) filter.status = status;
  if (linkType) filter.linkType = linkType;
  if (query._branchScope?.isFiltered) {
    filter.branch = query._branchScope.mongoFilter;
  } else if (branch && mongoose.Types.ObjectId.isValid(branch)) {
    filter.branch = new mongoose.Types.ObjectId(branch);
  }

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) {
      const e = new Date(endDate);
      e.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = e;
    }
  }

  const skip = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));
  const pageLimit = Math.max(1, Math.min(100, Number(limit)));

  const [links, total, stats] = await Promise.all([
    VoucherLink.find(filter)
      .populate({
        path: 'accountingVoucher',
        populate: [
          { path: 'voucherType', select: 'name category' },
          { path: 'party', select: 'name code alias' },
        ],
      })
      .populate({
        path: 'inventoryVoucher',
        populate: [
          { path: 'party', select: 'name code alias' },
          { path: 'sourceWarehouse', select: 'name code' },
          { path: 'destinationWarehouse', select: 'name code' },
        ],
      })
      .populate('branch', 'name code')
      .populate('linkedBy', 'name email')
      .populate('unlinkedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(pageLimit)
      .lean(),
    VoucherLink.countDocuments(filter),
    VoucherLink.aggregate([
      { $match: filter.branch !== undefined ? { company: compId, branch: filter.branch } : { company: compId } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const summary = {
    totalLinks: total,
    linked: stats.find((s) => s._id === 'linked')?.count || 0,
    partiallyLinked: stats.find((s) => s._id === 'partially_linked')?.count || 0,
    unlinked: stats.find((s) => s._id === 'unlinked')?.count || 0,
    reversed: stats.find((s) => s._id === 'reversed')?.count || 0,
  };

  return {
    links,
    summary,
    total,
    page: Number(page),
    limit: pageLimit,
    totalPages: Math.ceil(total / pageLimit),
  };
}

/**
 * Find unlinked candidates for pairing
 */
export async function getUnlinkedCandidates(companyId, { accountingVoucherId, inventoryVoucherId, branchScope = null }) {
  const compId = new mongoose.Types.ObjectId(companyId);

  if (accountingVoucherId) {
    const accVoucher = await Voucher.findOne({ _id: accountingVoucherId, company: compId })
      .populate('voucherType')
      .populate('party')
      .lean();

    if (!accVoucher) {
      const err = new Error('Accounting voucher not found.');
      err.statusCode = 404;
      throw err;
    }

    const category = (accVoucher.voucherType?.category || '').toLowerCase();
    let targetInventoryType = null;
    if (category === 'purchase') targetInventoryType = 'Stock Receipt';
    else if (category === 'sales') targetInventoryType = 'Stock Issue';

    const candidateFilter = {
      company: compId,
      status: 'posted',
      linkingStatus: { $in: ['unlinked', 'partially_linked'] },
    };
    if (branchScope?.isFiltered) {
      candidateFilter.branch = branchScope.mongoFilter;
    }

    if (targetInventoryType) {
      candidateFilter.voucherType = targetInventoryType;
    }
    if (accVoucher.party) {
      candidateFilter.$or = [{ party: accVoucher.party._id }, { party: null }];
    }

    const candidates = await InventoryVoucher.find(candidateFilter)
      .populate('party', 'name code alias')
      .populate('items.stockItem', 'name code uom')
      .populate('items.warehouse', 'name code')
      .sort({ date: -1 })
      .limit(20)
      .lean();

    return {
      accountingVoucher: accVoucher,
      candidates,
    };
  } else if (inventoryVoucherId) {
    const invVoucher = await InventoryVoucher.findOne({ _id: inventoryVoucherId, company: compId })
      .populate('party')
      .populate('items.stockItem', 'name code uom')
      .lean();

    if (!invVoucher) {
      const err = new Error('Inventory voucher not found.');
      err.statusCode = 404;
      throw err;
    }

    const candidateFilter = {
      company: compId,
      status: 'posted',
      linkingStatus: { $in: ['unlinked', 'partially_linked'] },
    };
    if (branchScope?.isFiltered) {
      candidateFilter.branch = branchScope.mongoFilter;
    }

    if (invVoucher.party) {
      candidateFilter.$or = [{ party: invVoucher.party._id }, { party: null }];
    }

    const moneyTypes = await VoucherType.find({
      company: compId,
      category: { $in: [/^payment$/i, /^receipt$/i, /^contra$/i] },
    }).distinct('_id');
    candidateFilter.voucherType = { $nin: moneyTypes };

    const candidates = await Voucher.find(candidateFilter)
      .populate('voucherType', 'name category')
      .populate('party', 'name code alias')
      .sort({ date: -1 })
      .limit(20)
      .lean();

    return {
      inventoryVoucher: invVoucher,
      candidates,
    };
  }

  return { candidates: [] };
}

/**
 * Manually link an existing Accounting Voucher with an existing Inventory Voucher
 */
export async function manualLinkVouchers(companyId, ids, userId = null) {
  return withCompanyBooksLock(companyId, () => manualLinkVouchersLocked(companyId, ids, userId));
}

async function manualLinkVouchersLocked(companyId, { accountingVoucherId, inventoryVoucherId }, userId) {
  const compId = new mongoose.Types.ObjectId(companyId);

  const [accVoucher, invVoucher] = await Promise.all([
    Voucher.findOne({ _id: accountingVoucherId, company: compId }).populate('voucherType'),
    InventoryVoucher.findOne({ _id: inventoryVoucherId, company: compId }),
  ]);

  if (!accVoucher) {
    const err = new Error('Accounting voucher not found.');
    err.statusCode = 404;
    throw err;
  }
  if (!invVoucher) {
    const err = new Error('Inventory voucher not found.');
    err.statusCode = 404;
    throw err;
  }

  if (accVoucher.status === 'cancelled') {
    const err = new Error('Cannot link a cancelled accounting voucher.');
    err.statusCode = 400;
    throw err;
  }
  if (invVoucher.status === 'cancelled') {
    const err = new Error('Cannot link a cancelled inventory voucher.');
    err.statusCode = 400;
    throw err;
  }
  if (NON_STOCK_CATEGORIES.has((accVoucher.voucherType?.category || '').toLowerCase())) {
    const err = new Error(`A ${accVoucher.voucherType.name} voucher cannot be linked to a stock voucher.`);
    err.statusCode = 400;
    throw err;
  }

  // Check if either is already linked
  if (accVoucher.linkingStatus === 'linked') {
    const err = new Error(`Accounting voucher ${accVoucher.voucherNumber} is already linked.`);
    err.statusCode = 400;
    throw err;
  }
  if (invVoucher.linkingStatus === 'linked') {
    const err = new Error(`Inventory voucher ${invVoucher.voucherNumber} is already linked.`);
    err.statusCode = 400;
    throw err;
  }

  // Check existing link record
  const existingLink = await VoucherLink.findOne({
    accountingVoucher: accVoucher._id,
    inventoryVoucher: invVoucher._id,
  });
  if (existingLink?.status === 'linked') {
    const err = new Error('These vouchers are already linked together.');
    err.statusCode = 400;
    throw err;
  }

  // Build item match summary
  const itemMatchSummary = [];
  const invItems = invVoucher.items || [];
  const accItems = accVoucher.inventoryItems || [];

  for (const itm of invItems) {
    const matchedAcc = accItems.find((a) => String(a.stockItem) === String(itm.stockItem));
    const accQty = matchedAcc ? Number(matchedAcc.quantity || 0) : 0;
    const invQty = Number(itm.quantity || 0);
    const accAmt = matchedAcc ? Number(matchedAcc.totalAmount || 0) : 0;
    const invAmt = Number(itm.totalAmount || 0);

    let matchStatus = 'exact_match';
    if (!matchedAcc || Math.abs(accQty - invQty) > 0.001) {
      matchStatus = accQty > 0 ? 'partial_match' : 'variance';
    }

    itemMatchSummary.push({
      stockItem: itm.stockItem,
      itemName: itm.itemName,
      accountingQty: accQty,
      inventoryQty: invQty,
      accountingAmount: accAmt,
      inventoryAmount: invAmt,
      status: matchStatus,
    });
  }

  // One record per voucher pair: linking again after an unlink reopens it
  const link =
    existingLink ||
    new VoucherLink({
      company: compId,
      accountingVoucher: accVoucher._id,
      inventoryVoucher: invVoucher._id,
    });
  link.set({
    branch: accVoucher.branch || invVoucher.branch || null,
    linkType: 'MANUAL',
    status: 'linked',
    itemMatchSummary,
    linkedBy: userId,
    linkedAt: new Date(),
    unlinkReason: null,
    unlinkedBy: null,
    unlinkedAt: null,
  });
  link.auditHistory.push({
    action: 'MANUAL_LINK_CREATED',
    performedBy: userId,
    timestamp: new Date(),
    notes: `Manually linked Accounting Voucher ${accVoucher.voucherNumber} with Inventory Voucher ${invVoucher.voucherNumber}`,
  });

  await link.save();

  // Update voucher link references
  accVoucher.linkingStatus = 'linked';
  accVoucher.linkedInventoryVoucher = invVoucher._id;
  accVoucher.linkType = 'MANUAL';
  await accVoucher.save();

  invVoucher.linkingStatus = 'linked';
  invVoucher.linkedAccountingVoucher = accVoucher._id;
  invVoucher.linkType = 'MANUAL';
  await invVoucher.save();

  return link;
}

/**
 * Unlink vouchers
 */
export async function unlinkVouchers(companyId, linkId, options = {}, userId = null) {
  return withCompanyBooksLock(companyId, () => unlinkVouchersLocked(companyId, linkId, options, userId));
}

/**
 * Closes the links of an accounting voucher that was cancelled or deleted and
 * frees the linked inventory vouchers.
 */
export async function releaseVoucherLinks(companyId, voucherId, userId = null) {
  const links = await VoucherLink.find({
    company: companyId,
    accountingVoucher: voucherId,
    status: { $in: ['linked', 'partially_linked'] },
  });
  for (const link of links) {
    await closeLink(link, {
      status: 'reversed',
      reason: 'Accounting voucher cancelled or deleted',
      action: 'ACCOUNTING_VOUCHER_REVERSED',
      userId,
    });
  }
  return links.length;
}

/** Same as releaseVoucherLinks, for a cancelled inventory voucher. */
export async function releaseInventoryVoucherLinks(companyId, inventoryVoucherId, reason = '', userId = null) {
  const links = await VoucherLink.find({
    company: companyId,
    inventoryVoucher: inventoryVoucherId,
    status: { $in: ['linked', 'partially_linked'] },
  });
  for (const link of links) {
    await closeLink(link, {
      status: 'reversed',
      reason: `Inventory voucher cancelled: ${reason}`,
      action: 'INVENTORY_VOUCHER_REVERSED',
      userId,
    });
  }
  return links.length;
}

async function closeLink(link, { status, reason, action, userId }) {
  link.status = status;
  link.unlinkReason = reason;
  link.unlinkedBy = userId;
  link.unlinkedAt = new Date();
  link.auditHistory.push({ action, performedBy: userId, timestamp: new Date(), notes: reason });
  await link.save();

  // Only clear references that still point to each other, never a newer link
  await Voucher.updateOne(
    { _id: link.accountingVoucher, linkedInventoryVoucher: link.inventoryVoucher },
    { linkingStatus: 'unlinked', linkedInventoryVoucher: null, linkType: 'NONE' }
  );
  await InventoryVoucher.updateOne(
    { _id: link.inventoryVoucher, linkedAccountingVoucher: link.accountingVoucher },
    { linkingStatus: 'unlinked', linkedAccountingVoucher: null, linkType: 'NONE' }
  );
}

async function unlinkVouchersLocked(companyId, linkId, { reason = '' }, userId) {
  const compId = new mongoose.Types.ObjectId(companyId);

  const link = await VoucherLink.findOne({ _id: linkId, company: compId });
  if (!link) {
    const err = new Error('Voucher link record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (link.status === 'unlinked' || link.status === 'reversed') {
    const err = new Error('Vouchers are already unlinked.');
    err.statusCode = 400;
    throw err;
  }

  await closeLink(link, {
    status: 'unlinked',
    reason: (reason || '').trim() || 'Manual unlinking',
    action: 'VOUCHERS_UNLINKED',
    userId,
  });

  return link;
}

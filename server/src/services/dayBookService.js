import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import Company from '../models/Company.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';

/**
 * Format ledger particulars for Day Book display.
 * Generates primary ledger name, counter ledger, and full double-entry summary.
 */
export function formatDayBookParticulars(voucher) {
  if (!voucher || !Array.isArray(voucher.entries)) {
    return {
      primary: 'General Ledger',
      counter: '',
      full: '',
      drLedgers: [],
      crLedgers: [],
    };
  }

  const category = voucher.voucherType?.category || 'Journal';
  const drEntries = voucher.entries.filter((e) => e.type === 'Dr');
  const crEntries = voucher.entries.filter((e) => e.type === 'Cr');

  const drLedgers = drEntries.map((e) => ({
    name: e.ledger?.name || 'Ledger',
    code: e.ledger?.code || '',
    amount: e.amount || 0,
    narration: e.narration || '',
  }));

  const crLedgers = crEntries.map((e) => ({
    name: e.ledger?.name || 'Ledger',
    code: e.ledger?.code || '',
    amount: e.amount || 0,
    narration: e.narration || '',
  }));

  const drNames = drLedgers.map((l) => l.name);
  const crNames = crLedgers.map((l) => l.name);

  let primary = '';
  let counter = '';

  if (category === 'Payment') {
    // In Payment, particulars highlights who was paid (Dr ledger)
    primary = drNames.join(', ') || 'Payment Account';
    counter = crNames.length ? `via ${crNames.join(', ')}` : '';
  } else if (category === 'Receipt') {
    // In Receipt, particulars highlights who paid (Cr ledger)
    primary = crNames.join(', ') || 'Receipt Account';
    counter = drNames.length ? `to ${drNames.join(', ')}` : '';
  } else if (category === 'Contra') {
    primary = `${drNames.join(', ')} / ${crNames.join(', ')}`;
    counter = 'Cash / Bank Transfer';
  } else if (category === 'Sales') {
    primary = drNames.join(', ') || 'Sundry Debtors';
    counter = crNames.length ? `to ${crNames.join(', ')}` : '';
  } else if (category === 'Purchase') {
    primary = crNames.join(', ') || 'Sundry Creditors';
    counter = drNames.length ? `via ${drNames.join(', ')}` : '';
  } else {
    // Journal / Debit Note / Credit Note / Other
    primary = drNames.join(', ') || 'Debit Head';
    counter = crNames.length ? `To: ${crNames.join(', ')}` : '';
  }

  const full = `${drNames.join(', ')} [Dr] / ${crNames.join(', ')} [Cr]`;

  return {
    primary,
    counter,
    full,
    drLedgers,
    crLedgers,
  };
}

/**
 * Robust date boundary parser.
 * Handles both date strings (YYYY-MM-DD) and ISO timestamp strings.
 * Ensures the entire span from 00:00:00.000 to 23:59:59.999 is covered.
 */
export function parseDateBounds(fromDateStr, toDateStr) {
  let from = null;
  let to = null;

  if (fromDateStr) {
    if (typeof fromDateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fromDateStr.trim())) {
      const [y, m, d] = fromDateStr.trim().split('-').map(Number);
      from = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    } else {
      const dt = new Date(fromDateStr);
      if (!isNaN(dt.getTime())) {
        dt.setHours(0, 0, 0, 0);
        from = dt;
      }
    }
  }

  if (toDateStr) {
    if (typeof toDateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(toDateStr.trim())) {
      const [y, m, d] = toDateStr.trim().split('-').map(Number);
      to = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
    } else {
      const dt = new Date(toDateStr);
      if (!isNaN(dt.getTime())) {
        dt.setHours(23, 59, 59, 999);
        to = dt;
      }
    }
  }

  return { from, to };
}

/**
 * Fetch Day Book report with vouchers, ledger entries, and accounting totals.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - Query parameters: fromDate, toDate, date, voucherType, status, search, page, limit, sortBy, sortOrder
 */
export async function getDayBook(companyId, query = {}) {
  const company = await Company.findById(companyId).select(
    'name mailingName financialYearFrom booksBeginningFrom currencySymbol currencyCode'
  );

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const {
    branch,
    branchId,
    date,
    fromDate,
    toDate,
    voucherType,
    status,
    search,
    page = 1,
    limit = 100,
    sortBy = 'date',
    sortOrder = 'asc',
  } = query;

  // 1. Determine effective date range
  let effectiveFrom = fromDate;
  let effectiveTo = toDate;

  if (date && !fromDate && !toDate) {
    effectiveFrom = date;
    effectiveTo = date;
  }

  const { from, to } = parseDateBounds(effectiveFrom, effectiveTo);

  // 2. Build base filter
  const filter = {
    company: new mongoose.Types.ObjectId(companyId),
  };

  const effectiveBranch = branchId || branch;
  if (effectiveBranch === 'legacy' || effectiveBranch === 'unassigned') {
    filter.branch = null;
  } else {
    const branchFilter = await resolveReportBranchFilter(companyId, query);
    if (branchFilter.isFiltered) {
      if (branchFilter.branchIds.length === 1) {
        filter.branch = branchFilter.branchIds[0];
      } else {
        filter.branch = { $in: branchFilter.branchIds };
      }
    }
  }

  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = from;
    if (to) filter.date.$lte = to;
  }

  if (voucherType) {
    if (mongoose.Types.ObjectId.isValid(voucherType)) {
      filter.voucherType = new mongoose.Types.ObjectId(voucherType);
    }
  }

  if (status && ['posted', 'draft', 'cancelled'].includes(status.toLowerCase())) {
    filter.status = status.toLowerCase();
  }

  if (search && search.trim()) {
    const term = search.trim();
    filter.$or = [
      { voucherNumber: { $regex: term, $options: 'i' } },
      { referenceNumber: { $regex: term, $options: 'i' } },
      { narration: { $regex: term, $options: 'i' } },
    ];
  }

  // 3. Pagination & Sorting
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(500, Math.max(1, parseInt(limit, 10) || 100));
  const skip = (pageNum - 1) * limitNum;

  const sortObj = {};
  sortObj[sortBy] = sortOrder === 'desc' ? -1 : 1;
  if (sortBy !== '_id') {
    sortObj.voucherNumber = 1;
    sortObj._id = 1;
  }

  // 4. Execute queries concurrently
  // We query:
  // a) List of vouchers with populated type, ledgers, and audit user
  // b) Total count for pagination
  // c) Aggregation for totals across the filtered date range
  const totalsMatch = { ...filter };
  // If status is filtered, totals match that status; otherwise all statuses
  delete totalsMatch.$or; // If search has $or, keep in main filter

  const [vouchersRaw, totalMatching, aggregationResult] = await Promise.all([
    Voucher.find(filter)
      .sort(sortObj)
      .skip(skip)
      .limit(limitNum)
      .populate('branch', 'name code city state')
      .populate('voucherType', 'name category nature numberingMethod prefix suffix')
      .populate({
        path: 'entries.ledger',
        select: 'name code alias group',
        populate: { path: 'group', select: 'name nature classification' },
      })
      .populate('createdBy', 'name email')
      .populate('cancelledBy', 'name email')
      .lean(),

    Voucher.countDocuments(filter),

    Voucher.aggregate([
      { $match: filter },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalDebit: { $sum: '$totalDebit' },
          totalCredit: { $sum: '$totalCredit' },
        },
      },
    ]),
  ]);

  // 5. Compute accounting totals:
  // In standard accounting, posted totals must only include 'posted' vouchers.
  // Drafts are unposted and must be excluded from accounting totals.
  // Cancelled vouchers have no balance effect and are excluded from accounting totals.
  const totals = {
    totalVouchers: 0,
    postedCount: 0,
    draftCount: 0,
    cancelledCount: 0,
    totalDebit: 0,
    totalCredit: 0,
    difference: 0,
    draftTotal: 0,
    cancelledTotal: 0,
  };

  aggregationResult.forEach((item) => {
    totals.totalVouchers += item.count;
    if (item._id === 'posted') {
      totals.postedCount = item.count;
      totals.totalDebit = Math.round((totals.totalDebit + (item.totalDebit || 0)) * 100) / 100;
      totals.totalCredit = Math.round((totals.totalCredit + (item.totalCredit || 0)) * 100) / 100;
    } else if (item._id === 'draft') {
      totals.draftCount = item.count;
      totals.draftTotal = Math.round((totals.draftTotal + (item.totalDebit || 0)) * 100) / 100;
    } else if (item._id === 'cancelled') {
      totals.cancelledCount = item.count;
      totals.cancelledTotal = Math.round((totals.cancelledTotal + (item.totalDebit || 0)) * 100) / 100;
    }
  });

  totals.difference = Math.round((totals.totalDebit - totals.totalCredit) * 100) / 100;

  // 6. Enrich vouchers with Day Book particulars
  const vouchers = vouchersRaw.map((v) => {
    const particularsInfo = formatDayBookParticulars(v);
    return {
      ...v,
      particulars: particularsInfo.primary,
      counterParticulars: particularsInfo.counter,
      particularsSummary: particularsInfo.full,
      debitAmount: v.totalDebit || 0,
      creditAmount: v.totalCredit || 0,
    };
  });

  return {
    company: {
      _id: company._id,
      name: company.name,
      mailingName: company.mailingName,
      financialYearFrom: company.financialYearFrom,
      booksBeginningFrom: company.booksBeginningFrom,
      currencySymbol: company.currencySymbol || '₹',
      currencyCode: company.currencyCode || 'INR',
    },
    period: {
      fromDate: effectiveFrom || null,
      toDate: effectiveTo || null,
      parsedFrom: from ? from.toISOString() : null,
      parsedTo: to ? to.toISOString() : null,
    },
    filters: {
      voucherType: voucherType || null,
      status: status || 'all',
      search: search || '',
    },
    vouchers,
    totals,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: totalMatching,
      totalPages: Math.ceil(totalMatching / limitNum) || 1,
    },
  };
}


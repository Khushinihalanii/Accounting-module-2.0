import Voucher from '../models/Voucher.js';
import {
  getNextVoucherNumber as serviceGetNextNumber,
  createVoucher as serviceCreateVoucher,
  updateVoucher as serviceUpdateVoucher,
  postVoucher as servicePostVoucher,
  cancelVoucher as serviceCancelVoucher,
  deleteDraftVoucher as serviceDeleteDraftVoucher,
  deleteVoucher as serviceDeleteVoucher,
} from '../services/voucherService.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function getNextVoucherNumber(req, res, next) {
  try {
    const { companyId } = req.params;
    const { voucherTypeId, date } = req.query;

    if (!voucherTypeId) {
      return errorResponse(res, 'Voucher type ID is required.', 'VALIDATION_ERROR', 400);
    }

    const data = await serviceGetNextNumber(companyId, voucherTypeId, date ? new Date(date) : new Date());
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function listVouchers(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      voucherType,
      status,
      search,
      fromDate,
      toDate,
      ledger,
      page = 1,
      limit = 50,
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;

    const filter = { company: companyId };

    if (voucherType) {
      filter.voucherType = voucherType;
    }

    if (status && ['posted', 'draft', 'cancelled'].includes(status)) {
      filter.status = status;
    }

    if (fromDate || toDate) {
      filter.date = {};
      if (fromDate) {
        const from = new Date(fromDate);
        from.setHours(0, 0, 0, 0);
        filter.date.$gte = from;
      }
      if (toDate) {
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);
        filter.date.$lte = to;
      }
    }

    if (ledger) {
      filter['entries.ledger'] = ledger;
    }

    if (search && search.trim()) {
      const term = search.trim();
      filter.$or = [
        { voucherNumber: { $regex: term, $options: 'i' } },
        { referenceNumber: { $regex: term, $options: 'i' } },
        { narration: { $regex: term, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const sortObj = {};
    sortObj[sortBy] = sortOrder === 'asc' ? 1 : -1;
    if (sortBy !== '_id') {
      sortObj._id = -1;
    }

    const [vouchers, total, statsResult] = await Promise.all([
      Voucher.find(filter)
        .sort(sortObj)
        .skip(skip)
        .limit(limitNum)
        .populate('voucherType', 'name category nature numberingMethod prefix suffix')
        .populate('entries.ledger', 'name code alias group costCentresApplicable')
        .populate('entries.costCentreAllocations.costCategory', 'name code')
        .populate('entries.costCentreAllocations.costCentre', 'name code parent')
        .populate('createdBy', 'name email'),
      Voucher.countDocuments(filter),
      Voucher.aggregate([
        { $match: { company: new (Voucher.base.Types.ObjectId)(companyId) } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalAmount: { $sum: '$totalDebit' },
          },
        },
      ]),
    ]);

    const stats = {
      totalCount: 0,
      postedCount: 0,
      draftCount: 0,
      cancelledCount: 0,
      postedAmount: 0,
    };

    statsResult.forEach((item) => {
      stats.totalCount += item.count;
      if (item._id === 'posted') {
        stats.postedCount = item.count;
        stats.postedAmount = item.totalAmount || 0;
      } else if (item._id === 'draft') {
        stats.draftCount = item.count;
      } else if (item._id === 'cancelled') {
        stats.cancelledCount = item.count;
      }
    });

    return successResponse(res, {
      vouchers,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      stats,
    });
  } catch (err) {
    next(err);
  }
}

export async function getVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;

    const voucher = await Voucher.findOne({ _id: id, company: companyId })
      .populate('voucherType')
      .populate({
        path: 'entries.ledger',
        select: 'name code alias group openingBalance openingBalanceType costCentresApplicable',
        populate: { path: 'group', select: 'name nature classification' },
      })
      .populate('entries.costCentreAllocations.costCategory', 'name code')
      .populate('entries.costCentreAllocations.costCentre', 'name code parent')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .populate('cancelledBy', 'name email')
      .populate('editHistory.editedBy', 'name email');

    if (!voucher) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

export async function createVoucher(req, res, next) {
  try {
    const { companyId } = req.params;
    const voucher = await serviceCreateVoucher(companyId, req.body, req.user._id);
    const budgetWarnings = voucher.budgetWarnings || [];
    const creditLimitWarnings = voucher.creditLimitWarnings || [];
    return successResponse(res, { voucher, budgetWarnings, creditLimitWarnings }, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateVoucher(req, res, next) {
  try {
    if (!req.isSuperAdmin) {
      return errorResponse(
        res,
        'Forbidden. Only Super Admin has permission to edit vouchers.',
        'FORBIDDEN',
        403
      );
    }
    const { companyId, id } = req.params;
    const voucher = await serviceUpdateVoucher(companyId, id, req.body, req.user._id);
    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

export async function postVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const voucher = await servicePostVoucher(companyId, id, req.user._id, req.body);
    const budgetWarnings = voucher.budgetWarnings || [];
    const creditLimitWarnings = voucher.creditLimitWarnings || [];
    return successResponse(res, { voucher, budgetWarnings, creditLimitWarnings, message: 'Voucher successfully posted.' });
  } catch (err) {
    next(err);
  }
}

export async function cancelVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const { reason } = req.body;
    const voucher = await serviceCancelVoucher(companyId, id, reason, req.user._id);
    return successResponse(res, { voucher, message: 'Voucher successfully cancelled.' });
  } catch (err) {
    next(err);
  }
}

export async function deleteVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const isSuperAdmin = !!req.isSuperAdmin;
    const result = await serviceDeleteVoucher(companyId, id, req.user?._id, isSuperAdmin);
    return successResponse(res, result, 'Voucher successfully deleted.');
  } catch (err) {
    next(err);
  }
}

export async function deleteDraftVoucher(req, res, next) {
  return deleteVoucher(req, res, next);
}


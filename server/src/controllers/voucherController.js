import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import Ledger from '../models/Ledger.js';
import {
  getNextVoucherNumber as serviceGetNextNumber,
  createVoucher as serviceCreateVoucher,
  updateVoucher as serviceUpdateVoucher,
  postVoucher as servicePostVoucher,
  cancelVoucher as serviceCancelVoucher,
  correctPostedVoucher as serviceCorrectPostedVoucher,
  deleteDraftVoucher as serviceDeleteDraftVoucher,
  deleteVoucher as serviceDeleteVoucher,
} from '../services/voucherService.js';
import { getPartyBillsAndAdvances } from '../services/billAllocationService.js';
import { parseDateBounds } from '../services/dayBookService.js';
import { getNegativeCashWarnings } from '../services/cashBalanceWarning.js';
import { isUserDocCompanyAdmin } from '../utils/tenantScope.js';
import {
  extractRawBranchParam,
  getUserBranchAuthContext,
  getCompanyAuthorizedBranchObjectIds,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
  validateAndAuthorizeBranch,
  assertDocumentBranchAccess,
  hasEffectivePermission,
} from '../utils/branchAccess.js';
import { escapeRegex } from '../utils/textInput.js';
import { successResponse, errorResponse } from '../utils/response.js';

const SORT_FIELDS = new Set([
  'date', 'voucherNumber', 'numericalNumber', 'totalDebit', 'totalCredit', 'status',
  'createdAt', 'updatedAt', 'referenceNumber', '_id',
]);

/** The right to exceed a credit limit comes from the user's role, never from the request body. */
function withCreditOverrideRight(req, payload) {
  return { ...payload, canOverrideCreditLimit: hasEffectivePermission(req, 'credit_limits.override') };
}

export async function getNextVoucherNumber(req, res, next) {
  try {
    const { companyId } = req.params;
    const { voucherTypeId, date, branch, branchId } = req.query;

    if (!voucherTypeId) {
      return errorResponse(res, 'Voucher type ID is required.', 'VALIDATION_ERROR', 400);
    }

    const rawBranch = req.branchId || branchId || branch || req.headers['x-branch-id'] || '';
    const rawStr = rawBranch ? String(rawBranch).trim() : '';
    const lower = rawStr.toLowerCase();

    let effectiveBranchId = null;
    if (rawStr && lower !== 'all' && lower !== 'consolidated' && lower !== 'null' && lower !== 'undefined') {
      if (lower === 'legacy' || lower === 'unassigned' || lower === 'none') {
        const ctx = getUserBranchAuthContext(req);
        if (!ctx.canViewLegacyUnassigned) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to generate numbers for unassigned branches.',
            'FORBIDDEN',
            403
          );
        }
        effectiveBranchId = null;
      } else {
        const verifiedBranch = await validateAndAuthorizeBranch(req, companyId, rawStr, {
          actionLabel: 'access records for',
        });
        effectiveBranchId = verifiedBranch._id.toString();
      }
    } else {
      const ctx = getUserBranchAuthContext(req);
      if (!ctx.canAccessAllBranches) {
        const authorizedIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
        const defaultId = req.user?.defaultBranch
          ? (req.user.defaultBranch._id || req.user.defaultBranch).toString()
          : '';
        if (authorizedIds.length === 1) {
          effectiveBranchId = authorizedIds[0].toString();
        } else if (defaultId && authorizedIds.some((id) => id.toString() === defaultId)) {
          effectiveBranchId = defaultId;
        } else {
          return errorResponse(
            res,
            'Access denied. Select an authorized branch to generate the next voucher number.',
            'FORBIDDEN',
            403
          );
        }
      }
    }

    const targetDate = date && !isNaN(new Date(date).getTime()) ? new Date(date) : new Date();

    const data = await serviceGetNextNumber(
      companyId,
      voucherTypeId,
      targetDate,
      effectiveBranchId
    );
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
      branch,
      branchId,
      page = 1,
      limit = 50,
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;

    const filter = { company: companyId };

    // Strict server-side branch scoping (explicit query params take precedence over header)
    const rawBranch =
      req.branchId || branchId || branch || (req.isConsolidated ? 'consolidated' : '') || req.headers['x-branch-id'] || '';
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch, {
      strictConsolidatedPermission: true,
    });

    if (branchScope.isFiltered) {
      filter.branch = branchScope.mongoFilter;
    }

    for (const [label, value] of [['voucher type', voucherType], ['ledger', ledger]]) {
      if (value && (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value))) {
        return errorResponse(res, `Invalid ${label} ID format.`, 'INVALID_ID', 400);
      }
    }

    if (voucherType) {
      filter.voucherType = voucherType;
    }

    if (status && ['posted', 'draft', 'cancelled'].includes(status)) {
      filter.status = status;
    }

    if (fromDate || toDate) {
      const { from, to } = parseDateBounds(fromDate, toDate);
      if (from || to) filter.date = {};
      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }

    if (ledger) {
      filter['entries.ledger'] = ledger;
    }

    if (typeof search === 'string' && search.trim()) {
      const escapedTerm = escapeRegex(search.trim());
      const matchingLedgers = await Ledger.find({
        company: companyId,
        $or: [
          { name: { $regex: escapedTerm, $options: 'i' } },
          { alias: { $regex: escapedTerm, $options: 'i' } },
        ],
      })
        .select('_id')
        .limit(500)
        .lean();
      const ledgerIds = matchingLedgers.map((l) => l._id);
      filter.$or = [
        ...(ledgerIds.length > 0
          ? [{ party: { $in: ledgerIds } }, { 'entries.ledger': { $in: ledgerIds } }]
          : []),
        { voucherNumber: { $regex: escapedTerm, $options: 'i' } },
        { referenceNumber: { $regex: escapedTerm, $options: 'i' } },
        { narration: { $regex: escapedTerm, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const sortObj = {};
    const sortField = SORT_FIELDS.has(sortBy) ? sortBy : 'date';
    sortObj[sortField] = sortOrder === 'asc' ? 1 : -1;
    if (sortField !== '_id') {
      sortObj._id = -1;
    }

    // Branch-scoped aggregate match
    const statsMatch = { company: new (mongoose.Types.ObjectId)(companyId) };
    if (filter.branch) {
      if (typeof filter.branch === 'object' && filter.branch.$in) {
        statsMatch.branch = { $in: filter.branch.$in.map((id) => new (mongoose.Types.ObjectId)(id)) };
      } else {
        statsMatch.branch = new (mongoose.Types.ObjectId)(filter.branch);
      }
    } else if (filter.branch === null) {
      statsMatch.branch = null;
    }

    const [vouchers, total, statsResult] = await Promise.all([
      Voucher.find(filter)
        .sort(sortObj)
        .skip(skip)
        .limit(limitNum)
        .populate('branch', 'name code city state')
        .populate('voucherType', 'name category nature numberingMethod prefix suffix')
        .populate('party', 'name code alias accountType gstin pan mailingDetails taxDetails')
        .populate('linkedInventoryVoucher', 'voucherNumber date')
        .populate('bankAccount', 'name code alias')
        .populate({
          path: 'entries.ledger',
          select: 'name code alias group costCentresApplicable taxDetails hsnSacCode',
          populate: { path: 'group', select: 'name nature classification' },
        })
        .populate('entries.costCentreAllocations.costCategory', 'name code')
        .populate('entries.costCentreAllocations.costCentre', 'name code parent')
        .populate('createdBy', 'name email'),
      Voucher.countDocuments(filter),
      Voucher.aggregate([
        { $match: statsMatch },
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

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher ID format.', 'INVALID_ID', 400);
    }

    const voucher = await Voucher.findOne({ _id: id, company: companyId })
      .populate('branch', 'name code city state')
      .populate('voucherType')
      .populate('party', 'name code alias accountType gstin pan mailingDetails taxDetails')
      .populate('linkedInventoryVoucher', 'voucherNumber date')
      .populate('bankAccount', 'name code alias')
      .populate({
        path: 'entries.ledger',
        select: 'name code alias group openingBalance openingBalanceType costCentresApplicable taxDetails hsnSacCode',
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

    // Branch authorization check (blocks unauthorized & legacy unassigned records)
    assertDocumentBranchAccess(req, voucher, 'view vouchers for');

    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve eligible open bills and available unadjusted advances for a party.
 */
export async function getPartyBills(req, res, next) {
  try {
    const { companyId, partyId } = req.params;
    const { asOfDate } = req.query;

    if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
      return errorResponse(res, 'Valid Party ID is required.', 'INVALID_ID', 400);
    }

    const rawBranch = extractRawBranchParam(req);
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranch);
    const data = await getPartyBillsAndAdvances(companyId, partyId, asOfDate || new Date(), branchScope);
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function createVoucher(req, res, next) {
  try {
    const { companyId } = req.params;

    // Reject voucher creation in consolidated view
    const rawHeaderBranch = String(req.headers['x-branch-id'] || '').trim().toLowerCase();
    const rawBodyBranch = String(req.body?.branch || req.body?.branchId || '').trim().toLowerCase();
    const isExplicitConsolidated =
      req.isConsolidated ||
      rawHeaderBranch === 'all' ||
      rawHeaderBranch === 'consolidated' ||
      rawBodyBranch === 'all' ||
      rawBodyBranch === 'consolidated';

    if (isExplicitConsolidated) {
      return errorResponse(
        res,
        'Voucher creation is not allowed in consolidated view. Please select a specific branch to create or post a voucher.',
        'BRANCH_REQUIRED',
        400
      );
    }

    const rawRequestedBranch =
      req.branchId ||
      req.body?.branchId ||
      req.body?.branch ||
      req.headers['x-branch-id'] ||
      '';
    const ctx = getUserBranchAuthContext(req);
    const resolvedBranchDoc = await resolveAuthorizedWritableBranch(req, companyId, rawRequestedBranch, {
      required: !ctx.canAccessAllBranches,
      actionLabel: 'create vouchers for',
    });
    const effectiveBranchId = resolvedBranchDoc ? resolvedBranchDoc._id.toString() : null;

    // Sanitize and validate critical ObjectId fields to prevent CastErrors
    const rawVoucherType = req.body?.voucherType || req.body?.voucherTypeId;
    if (!rawVoucherType || !mongoose.Types.ObjectId.isValid(rawVoucherType.toString())) {
      return errorResponse(res, 'Valid Voucher Type ID is required.', 'VALIDATION_ERROR', 400);
    }

    let sanitizedBankAccount = req.body?.bankAccount || null;
    if (sanitizedBankAccount && typeof sanitizedBankAccount === 'object' && sanitizedBankAccount._id) {
      sanitizedBankAccount = sanitizedBankAccount._id;
    }
    if (sanitizedBankAccount === '' || sanitizedBankAccount === 'undefined' || sanitizedBankAccount === 'null') {
      sanitizedBankAccount = null;
    } else if (sanitizedBankAccount && !mongoose.Types.ObjectId.isValid(sanitizedBankAccount.toString())) {
      return errorResponse(res, `Invalid bank account ID format: "${sanitizedBankAccount}".`, 'INVALID_ID', 400);
    }

    let sanitizedParty = req.body?.party || null;
    if (sanitizedParty && typeof sanitizedParty === 'object' && sanitizedParty._id) {
      sanitizedParty = sanitizedParty._id;
    }
    if (sanitizedParty === '' || sanitizedParty === 'undefined' || sanitizedParty === 'null') {
      sanitizedParty = null;
    } else if (sanitizedParty && !mongoose.Types.ObjectId.isValid(sanitizedParty.toString())) {
      return errorResponse(res, `Invalid party ID format: "${sanitizedParty}".`, 'INVALID_ID', 400);
    }

    // Sanitize and validate entries ledger IDs
    const rawEntries = Array.isArray(req.body?.entries) ? [...req.body.entries] : [];
    for (let i = 0; i < rawEntries.length; i++) {
      const ent = rawEntries[i] || {};
      let ledId = ent.ledger && typeof ent.ledger === 'object' ? ent.ledger._id : ent.ledger;
      if (!ledId || !mongoose.Types.ObjectId.isValid(ledId.toString())) {
        return errorResponse(res, `Row #${i + 1}: Selected ledger is invalid or missing.`, 'VALIDATION_ERROR', 400);
      }
      ent.ledger = ledId.toString();
    }

    const payload = {
      ...req.body,
      voucherType: rawVoucherType.toString(),
      voucherTypeId: rawVoucherType.toString(),
      bankAccount: sanitizedBankAccount ? sanitizedBankAccount.toString() : null,
      party: sanitizedParty ? sanitizedParty.toString() : null,
      branch: effectiveBranchId,
      entries: rawEntries,
    };

    const voucher = await serviceCreateVoucher(companyId, withCreditOverrideRight(req, payload), req.user._id);
    const budgetWarnings = voucher.budgetWarnings || [];
    const creditLimitWarnings = voucher.creditLimitWarnings || [];
    const cashWarnings = await getNegativeCashWarnings(companyId, voucher);
    return successResponse(res, { voucher, budgetWarnings, creditLimitWarnings, cashWarnings }, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher ID format.', 'INVALID_ID', 400);
    }
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    assertDocumentBranchAccess(req, existing, 'update vouchers for');

    // Restrict posted voucher editing to Super Admin; draft vouchers can be updated by authorized users
    if (existing.status === 'posted' && !req.isSuperAdmin) {
      return errorResponse(
        res,
        'Forbidden. Posted vouchers cannot be edited through the draft-edit workflow; Super Admin authorization is required.',
        'FORBIDDEN',
        403
      );
    }

    // Keep posting separate unless user has explicit posting/super-admin permission
    const requestedStatus = String(req.body?.status ?? '').trim().toLowerCase();
    if (existing.status === 'draft' && requestedStatus && requestedStatus !== 'draft' && !req.isSuperAdmin) {
      if (!hasEffectivePermission(req, 'vouchers.post')) {
        return errorResponse(
          res,
          'Forbidden. Separate voucher posting authorization (vouchers.post) is required to post a draft.',
          'FORBIDDEN',
          403
        );
      }
    }

    // Sanitize ObjectId fields on update payload
    const sanitizedBody = { ...req.body };
    if (sanitizedBody.voucherType && typeof sanitizedBody.voucherType === 'object' && sanitizedBody.voucherType._id) {
      sanitizedBody.voucherType = sanitizedBody.voucherType._id.toString();
    }
    if (sanitizedBody.branch !== undefined) {
      let nextBranch = sanitizedBody.branch && typeof sanitizedBody.branch === 'object' && sanitizedBody.branch._id
        ? sanitizedBody.branch._id
        : sanitizedBody.branch;
      if (nextBranch === '' || nextBranch === 'all' || nextBranch === 'consolidated' || nextBranch === 'undefined' || nextBranch === 'null') {
        const ctx = getUserBranchAuthContext(req);
        if (!ctx.canViewLegacyUnassigned) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to clear branch assignment.',
            'FORBIDDEN',
            403
          );
        }
        nextBranch = null;
      } else if (nextBranch) {
        const verifiedBranch = await validateAndAuthorizeBranch(req, companyId, nextBranch, {
          requireActive: true,
          actionLabel: 'assign',
        });
        nextBranch = verifiedBranch._id.toString();
      }
      sanitizedBody.branch = nextBranch ? nextBranch.toString() : null;
    }
    if (sanitizedBody.party !== undefined) {
      let nextParty = sanitizedBody.party && typeof sanitizedBody.party === 'object' && sanitizedBody.party._id
        ? sanitizedBody.party._id
        : sanitizedBody.party;
      if (nextParty === '' || nextParty === 'undefined' || nextParty === 'null') {
        nextParty = null;
      } else if (nextParty && !mongoose.Types.ObjectId.isValid(nextParty.toString())) {
        return errorResponse(res, 'Invalid party ID format.', 'INVALID_ID', 400);
      }
      sanitizedBody.party = nextParty ? nextParty.toString() : null;
    }
    if (sanitizedBody.bankAccount !== undefined) {
      let nextBank = sanitizedBody.bankAccount && typeof sanitizedBody.bankAccount === 'object' && sanitizedBody.bankAccount._id
        ? sanitizedBody.bankAccount._id
        : sanitizedBody.bankAccount;
      if (nextBank === '' || nextBank === 'undefined' || nextBank === 'null') {
        nextBank = null;
      } else if (nextBank && !mongoose.Types.ObjectId.isValid(nextBank.toString())) {
        return errorResponse(res, 'Invalid bank account ID format.', 'INVALID_ID', 400);
      }
      sanitizedBody.bankAccount = nextBank ? nextBank.toString() : null;
    }
    if (Array.isArray(sanitizedBody.entries)) {
      sanitizedBody.entries = sanitizedBody.entries.map((rawEntry) => {
        const ent = rawEntry || {};
        const ledId = ent.ledger && typeof ent.ledger === 'object' ? ent.ledger._id : ent.ledger;
        return { ...ent, ledger: ledId ? ledId.toString() : ledId };
      });
    }

    const voucher = await serviceUpdateVoucher(companyId, id, withCreditOverrideRight(req, sanitizedBody), req.user._id);
    return successResponse(res, { voucher, cashWarnings: await getNegativeCashWarnings(companyId, voucher) });
  } catch (err) {
    next(err);
  }
}

export async function postVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher ID format.', 'INVALID_ID', 400);
    }
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    assertDocumentBranchAccess(req, existing, 'post vouchers for');

    const voucher = await servicePostVoucher(companyId, id, req.user._id, withCreditOverrideRight(req, req.body));
    const budgetWarnings = voucher.budgetWarnings || [];
    const creditLimitWarnings = voucher.creditLimitWarnings || [];
    const cashWarnings = await getNegativeCashWarnings(companyId, voucher);
    return successResponse(res, {
      voucher,
      budgetWarnings,
      creditLimitWarnings,
      cashWarnings,
      message: 'Voucher successfully posted.',
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher ID format.', 'INVALID_ID', 400);
    }
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    assertDocumentBranchAccess(req, existing, 'cancel vouchers for');

    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const voucher = await serviceCancelVoucher(companyId, id, reason, req.user._id);
    return successResponse(res, { voucher, message: 'Voucher successfully cancelled.' });
  } catch (err) {
    next(err);
  }
}

export async function correctPostedVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher ID format.', 'INVALID_ID', 400);
    }
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    assertDocumentBranchAccess(req, existing, 'correct vouchers for');

    const sanitizedBody = { ...req.body };
    if (sanitizedBody.branch !== undefined) {
      let nextBranch =
        sanitizedBody.branch && typeof sanitizedBody.branch === 'object' && sanitizedBody.branch._id
          ? sanitizedBody.branch._id
          : sanitizedBody.branch;
      if (nextBranch === '' || nextBranch === 'undefined' || nextBranch === 'null') {
        nextBranch = null;
      } else if (nextBranch && !mongoose.Types.ObjectId.isValid(nextBranch.toString())) {
        return errorResponse(res, 'Invalid branch ID format.', 'INVALID_ID', 400);
      }
      const existingBranchStr = existing.branch ? existing.branch.toString() : null;
      const nextBranchStr = nextBranch ? nextBranch.toString() : null;
      if (nextBranchStr !== existingBranchStr && !req.isSuperAdmin) {
        return errorResponse(
          res,
          'Access denied. Posted voucher branch assignment cannot be altered during correction.',
          'FORBIDDEN',
          403
        );
      }
      sanitizedBody.branch = existing.branch || null;
    }
    if (sanitizedBody.party !== undefined) {
      let nextParty =
        sanitizedBody.party && typeof sanitizedBody.party === 'object' && sanitizedBody.party._id
          ? sanitizedBody.party._id
          : sanitizedBody.party;
      if (nextParty === '' || nextParty === 'undefined' || nextParty === 'null') {
        nextParty = null;
      } else if (nextParty && !mongoose.Types.ObjectId.isValid(nextParty.toString())) {
        return errorResponse(res, 'Invalid party ID format.', 'INVALID_ID', 400);
      }
      sanitizedBody.party = nextParty ? nextParty.toString() : null;
    }
    if (sanitizedBody.bankAccount !== undefined) {
      let nextBank =
        sanitizedBody.bankAccount &&
        typeof sanitizedBody.bankAccount === 'object' &&
        sanitizedBody.bankAccount._id
          ? sanitizedBody.bankAccount._id
          : sanitizedBody.bankAccount;
      if (nextBank === '' || nextBank === 'undefined' || nextBank === 'null') {
        nextBank = null;
      } else if (nextBank && !mongoose.Types.ObjectId.isValid(nextBank.toString())) {
        return errorResponse(res, 'Invalid bank account ID format.', 'INVALID_ID', 400);
      }
      sanitizedBody.bankAccount = nextBank ? nextBank.toString() : null;
    }
    if (Array.isArray(sanitizedBody.entries)) {
      sanitizedBody.entries = sanitizedBody.entries.map((rawEntry) => {
        const ent = rawEntry || {};
        const ledId = ent.ledger && typeof ent.ledger === 'object' ? ent.ledger._id : ent.ledger;
        return { ...ent, ledger: ledId ? ledId.toString() : ledId };
      });
    }

    const result = await serviceCorrectPostedVoucher(
      companyId,
      id,
      withCreditOverrideRight(req, sanitizedBody),
      req.user._id
    );
    return successResponse(
      res,
      {
        originalVoucherId: result.originalVoucherId,
        originalVoucherNumber: result.originalVoucherNumber,
        voucher: result.voucher,
        budgetWarnings: result.budgetWarnings,
        creditLimitWarnings: result.creditLimitWarnings,
        cashWarnings: await getNegativeCashWarnings(companyId, result.voucher),
        message: `Voucher ${result.originalVoucherNumber} reversed and replaced by ${result.voucher?.voucherNumber || ''}.`,
      },
      200
    );
  } catch (err) {
    next(err);
  }
}

export async function deleteVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher ID format.', 'INVALID_ID', 400);
    }
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    assertDocumentBranchAccess(req, existing, 'delete vouchers for');

    const isCompanyAdmin = isUserDocCompanyAdmin(req.user, req.userPermissions);
    const result = await serviceDeleteVoucher(companyId, id, req.user?._id, isCompanyAdmin);
    return successResponse(res, result, 'Voucher successfully deleted.');
  } catch (err) {
    next(err);
  }
}

export async function deleteDraftVoucher(req, res, next) {
  return deleteVoucher(req, res, next);
}

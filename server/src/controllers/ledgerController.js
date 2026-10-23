import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import {
  seedCompanyPredefinedLedgers,
  validateLedgerGroup,
  validateLedgerDeletion,
  calculateLedgerStats,
} from '../services/ledgerService.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * List all ledgers for a company with search, group filter, nature filter, and pagination
 */
export async function listLedgers(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      search = '',
      groupId = '',
      nature = '',
      isSystem,
      isActive,
      page,
      limit,
    } = req.query;

    // Ensure predefined ledgers (Cash, P&L) exist for this company
    const count = await Ledger.countDocuments({ company: companyId });
    if (count === 0) {
      await seedCompanyPredefinedLedgers(companyId);
    }

    const filter = { company: companyId };

    if (search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { name: regex },
        { alias: regex },
        { code: regex },
        { 'taxDetails.panNumber': regex },
        { 'taxDetails.gstin': regex },
      ];
    }

    if (groupId && mongoose.Types.ObjectId.isValid(groupId)) {
      filter.group = groupId;
    }

    if (typeof isSystem !== 'undefined') {
      filter.isSystem = isSystem === 'true';
    }

    if (typeof isActive !== 'undefined') {
      filter.isActive = isActive === 'true';
    }

    // If filtering by nature, resolve matching group IDs first
    if (nature && ['Assets', 'Liabilities', 'Income', 'Expenses'].includes(nature)) {
      const groupsWithNature = await AccountingGroup.find({
        company: companyId,
        nature,
      }).select('_id');
      const groupIds = groupsWithNature.map((g) => g._id);

      if (filter.group) {
        // If both groupId and nature are provided, check intersection
        if (!groupIds.some((id) => id.toString() === filter.group.toString())) {
          return successResponse(res, {
            ledgers: [],
            total: 0,
            stats: await calculateLedgerStats(companyId),
          });
        }
      } else {
        filter.group = { $in: groupIds };
      }
    }

    let query = Ledger.find(filter)
      .populate({
        path: 'group',
        select: 'name nature affectsGrossProfit isSubLedger isSystem parent',
        populate: {
          path: 'parent',
          select: 'name nature',
        },
      })
      .sort({ name: 1 })
      .collation({ locale: 'en', strength: 2 });

    const total = await Ledger.countDocuments(filter);

    let ledgers;
    if (page && limit) {
      const p = Math.max(1, parseInt(page, 10));
      const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
      ledgers = await query.skip((p - 1) * l).limit(l);
    } else {
      ledgers = await query;
    }

    const stats = await calculateLedgerStats(companyId);

    return successResponse(res, {
      ledgers,
      total,
      stats,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single ledger by ID with populated group lineage
 */
export async function getLedger(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid ledger ID format.', 'INVALID_LEDGER_ID', 400);
    }

    const ledger = await Ledger.findOne({ _id: id, company: companyId }).populate({
      path: 'group',
      select: 'name alias code nature affectsGrossProfit isSubLedger isSystem parent',
      populate: {
        path: 'parent',
        select: 'name nature',
      },
    });

    if (!ledger) {
      return errorResponse(res, 'Ledger not found.', 'NOT_FOUND', 404);
    }

    return successResponse(res, { ledger });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new ledger
 */
export async function createLedger(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      name,
      alias,
      code,
      group: groupId,
      openingBalance = 0,
      openingBalanceType = 'Dr',
      description,
      mailingDetails,
      bankingDetails,
      taxDetails,
      maintainBalancesBillByBill,
      defaultCreditPeriod,
      costCentresApplicable,
      isActive = true,
    } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Ledger name is required.', 'NAME_REQUIRED', 400);
    }

    if (!groupId) {
      return errorResponse(res, 'Accounting group reference is required.', 'GROUP_REQUIRED', 400);
    }

    // Validate that group belongs to the company
    const groupDoc = await validateLedgerGroup(companyId, groupId);

    const numBalance = Number(openingBalance) || 0;
    if (numBalance < 0) {
      return errorResponse(res, 'Opening balance amount must be zero or positive.', 'INVALID_OPENING_BALANCE', 400);
    }

    if (!['Dr', 'Cr'].includes(openingBalanceType)) {
      return errorResponse(res, 'Opening balance type must be either "Dr" or "Cr".', 'INVALID_BALANCE_TYPE', 400);
    }

    const ledger = await Ledger.create({
      company: companyId,
      name: name.trim(),
      alias: (alias || '').trim(),
      code: (code || '').trim(),
      group: groupDoc._id,
      openingBalance: numBalance,
      openingBalanceType,
      description: (description || '').trim(),
      mailingDetails: {
        name: mailingDetails?.name?.trim() || name.trim(),
        address: mailingDetails?.address?.trim() || '',
        country: mailingDetails?.country?.trim() || 'India',
        state: mailingDetails?.state?.trim() || '',
        city: mailingDetails?.city?.trim() || '',
        pincode: mailingDetails?.pincode?.trim() || '',
      },
      bankingDetails: {
        accountNumber: bankingDetails?.accountNumber?.trim() || '',
        ifscCode: bankingDetails?.ifscCode?.trim()?.toUpperCase() || '',
        bankName: bankingDetails?.bankName?.trim() || '',
        branchName: bankingDetails?.branchName?.trim() || '',
      },
      taxDetails: {
        panNumber: taxDetails?.panNumber?.trim()?.toUpperCase() || '',
        gstin: taxDetails?.gstin?.trim()?.toUpperCase() || '',
        gstRegistrationType: taxDetails?.gstRegistrationType || 'Unregistered',
      },
      maintainBalancesBillByBill: Boolean(maintainBalancesBillByBill),
      defaultCreditPeriod: Math.max(0, parseInt(defaultCreditPeriod, 10) || 0),
      costCentresApplicable: Boolean(costCentresApplicable),
      isSystem: false,
      isActive: Boolean(isActive),
    });

    const populated = await Ledger.findById(ledger._id).populate({
      path: 'group',
      select: 'name nature affectsGrossProfit isSubLedger',
    });

    return successResponse(res, { ledger: populated }, 201);
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(
        res,
        `A ledger named "${req.body.name}" already exists in this company.`,
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }
    next(error);
  }
}

/**
 * Bulk create multiple ledgers
 */
export async function createMultipleLedgers(req, res, next) {
  try {
    const { companyId } = req.params;
    const { ledgers } = req.body;

    if (!Array.isArray(ledgers) || ledgers.length === 0) {
      return errorResponse(res, 'An array of ledgers is required for bulk creation.', 'INVALID_PAYLOAD', 400);
    }

    if (ledgers.length > 100) {
      return errorResponse(res, 'Cannot create more than 100 ledgers in a single batch.', 'BATCH_TOO_LARGE', 400);
    }

    // Check for in-payload duplicate names
    const seenNames = new Set();
    for (const item of ledgers) {
      const trimmed = (item.name || '').trim().toLowerCase();
      if (!trimmed) {
        return errorResponse(res, 'All ledgers in the batch must have a valid name.', 'NAME_REQUIRED', 400);
      }
      if (seenNames.has(trimmed)) {
        return errorResponse(
          res,
          `Duplicate ledger name "${item.name}" found in bulk creation payload.`,
          'DUPLICATE_IN_PAYLOAD',
          400
        );
      }
      seenNames.add(trimmed);
    }

    // Validate and prepare records
    const createdDocs = [];
    for (const item of ledgers) {
      if (!item.group) {
        return errorResponse(res, `Ledger "${item.name}" is missing an Accounting Group.`, 'GROUP_REQUIRED', 400);
      }

      await validateLedgerGroup(companyId, item.group);

      const bal = Number(item.openingBalance) || 0;
      const balType = ['Dr', 'Cr'].includes(item.openingBalanceType) ? item.openingBalanceType : 'Dr';

      const created = await Ledger.create({
        company: companyId,
        name: item.name.trim(),
        alias: (item.alias || '').trim(),
        code: (item.code || '').trim(),
        group: item.group,
        openingBalance: Math.max(0, bal),
        openingBalanceType: balType,
        isSystem: false,
        maintainBalancesBillByBill: Boolean(item.maintainBalancesBillByBill),
        defaultCreditPeriod: Math.max(0, parseInt(item.defaultCreditPeriod, 10) || 0),
        costCentresApplicable: Boolean(item.costCentresApplicable),
      });

      createdDocs.push(created);
    }

    return successResponse(
      res,
      { count: createdDocs.length, ledgers: createdDocs },
      201
    );
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(
        res,
        'One or more ledger names already exist in this company.',
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }
    next(error);
  }
}

/**
 * Update (Alter) an existing ledger
 */
export async function updateLedger(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const {
      name,
      alias,
      code,
      group: groupId,
      openingBalance,
      openingBalanceType,
      description,
      mailingDetails,
      bankingDetails,
      taxDetails,
      maintainBalancesBillByBill,
      defaultCreditPeriod,
      costCentresApplicable,
      isActive,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid ledger ID format.', 'INVALID_LEDGER_ID', 400);
    }

    const ledger = await Ledger.findOne({ _id: id, company: companyId });
    if (!ledger) {
      return errorResponse(res, 'Ledger not found.', 'NOT_FOUND', 404);
    }

    // System ledger protection: cannot rename Cash or Profit & Loss A/c
    if (ledger.isSystem && name && name.trim().toLowerCase() !== ledger.name.toLowerCase()) {
      return errorResponse(
        res,
        `Cannot rename system-defined ledger "${ledger.name}".`,
        'CANNOT_RENAME_SYSTEM_LEDGER',
        403
      );
    }

    if (name && name.trim()) {
      ledger.name = name.trim();
    }

    if (typeof alias !== 'undefined') ledger.alias = alias.trim();
    if (typeof code !== 'undefined') ledger.code = code.trim();
    if (typeof description !== 'undefined') ledger.description = description.trim();

    // Group alteration
    if (groupId && groupId.toString() !== ledger.group.toString()) {
      const groupDoc = await validateLedgerGroup(companyId, groupId);
      ledger.group = groupDoc._id;
    }

    // Opening balance updates
    if (typeof openingBalance !== 'undefined') {
      const numBal = Number(openingBalance) || 0;
      if (numBal < 0) {
        return errorResponse(res, 'Opening balance amount must be zero or positive.', 'INVALID_OPENING_BALANCE', 400);
      }
      ledger.openingBalance = numBal;
    }

    if (openingBalanceType && ['Dr', 'Cr'].includes(openingBalanceType)) {
      ledger.openingBalanceType = openingBalanceType;
    }

    // Mailing details
    if (mailingDetails) {
      ledger.mailingDetails = {
        name: typeof mailingDetails.name !== 'undefined' ? mailingDetails.name.trim() : ledger.mailingDetails?.name || '',
        address: typeof mailingDetails.address !== 'undefined' ? mailingDetails.address.trim() : ledger.mailingDetails?.address || '',
        country: typeof mailingDetails.country !== 'undefined' ? mailingDetails.country.trim() : ledger.mailingDetails?.country || 'India',
        state: typeof mailingDetails.state !== 'undefined' ? mailingDetails.state.trim() : ledger.mailingDetails?.state || '',
        city: typeof mailingDetails.city !== 'undefined' ? mailingDetails.city.trim() : ledger.mailingDetails?.city || '',
        pincode: typeof mailingDetails.pincode !== 'undefined' ? mailingDetails.pincode.trim() : ledger.mailingDetails?.pincode || '',
      };
    }

    // Banking details
    if (bankingDetails) {
      ledger.bankingDetails = {
        accountNumber: typeof bankingDetails.accountNumber !== 'undefined' ? bankingDetails.accountNumber.trim() : ledger.bankingDetails?.accountNumber || '',
        ifscCode: typeof bankingDetails.ifscCode !== 'undefined' ? bankingDetails.ifscCode.trim().toUpperCase() : ledger.bankingDetails?.ifscCode || '',
        bankName: typeof bankingDetails.bankName !== 'undefined' ? bankingDetails.bankName.trim() : ledger.bankingDetails?.bankName || '',
        branchName: typeof bankingDetails.branchName !== 'undefined' ? bankingDetails.branchName.trim() : ledger.bankingDetails?.branchName || '',
      };
    }

    // Tax details
    if (taxDetails) {
      ledger.taxDetails = {
        panNumber: typeof taxDetails.panNumber !== 'undefined' ? taxDetails.panNumber.trim().toUpperCase() : ledger.taxDetails?.panNumber || '',
        gstin: typeof taxDetails.gstin !== 'undefined' ? taxDetails.gstin.trim().toUpperCase() : ledger.taxDetails?.gstin || '',
        gstRegistrationType: taxDetails.gstRegistrationType || ledger.taxDetails?.gstRegistrationType || 'Unregistered',
      };
    }

    if (typeof maintainBalancesBillByBill !== 'undefined') {
      ledger.maintainBalancesBillByBill = Boolean(maintainBalancesBillByBill);
    }

    if (typeof defaultCreditPeriod !== 'undefined') {
      ledger.defaultCreditPeriod = Math.max(0, parseInt(defaultCreditPeriod, 10) || 0);
    }

    if (typeof costCentresApplicable !== 'undefined') {
      ledger.costCentresApplicable = Boolean(costCentresApplicable);
    }

    if (typeof isActive !== 'undefined') {
      ledger.isActive = Boolean(isActive);
    }

    await ledger.save();

    const updated = await Ledger.findById(ledger._id).populate({
      path: 'group',
      select: 'name nature affectsGrossProfit isSubLedger',
    });

    return successResponse(res, { ledger: updated });
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(
        res,
        `A ledger named "${req.body.name}" already exists in this company.`,
        'DUPLICATE_LEDGER_NAME',
        400
      );
    }
    next(error);
  }
}

/**
 * Delete a custom ledger safely
 */
export async function deleteLedger(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid ledger ID format.', 'INVALID_LEDGER_ID', 400);
    }

    // Validate safe deletion (checks system status and transaction references)
    const ledger = await validateLedgerDeletion(companyId, id);

    await Ledger.deleteOne({ _id: id });

    return successResponse(res, { deletedId: id, name: ledger.name });
  } catch (error) {
    next(error);
  }
}

/**
 * Get summary KPI stats for company ledgers
 */
export async function getLedgerStats(req, res, next) {
  try {
    const { companyId } = req.params;
    const stats = await calculateLedgerStats(companyId);
    return successResponse(res, { stats });
  } catch (error) {
    next(error);
  }
}

import mongoose from 'mongoose';
import VoucherType, {
  PREDEFINED_VOUCHER_TYPES,
  VOUCHER_CATEGORIES,
  NUMBERING_METHODS,
  RESTART_PERIODICITIES,
} from '../models/VoucherType.js';
import Transaction from '../models/Transaction.js';
import Voucher from '../models/Voucher.js';

/**
 * Auto-initialize standard predefined voucher types mandated by Tally.ERP 9.
 * Idempotent: existing voucher types will not be duplicated.
 */
export async function seedCompanyPredefinedVoucherTypes(companyId, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    throw new Error('Invalid company ID provided for voucher type initialization');
  }

  const results = [];

  for (const item of PREDEFINED_VOUCHER_TYPES) {
    const existing = await VoucherType.findOne({
      company: companyId,
      name: item.name,
    }).collation({ locale: 'en', strength: 2 });

    if (!existing) {
      const created = await VoucherType.create({
        company: companyId,
        name: item.name,
        category: item.category,
        nature: item.nature,
        isSystem: true,
        isActive: true,
        numberingMethod: item.numberingMethod || 'Automatic',
        startingNumber: 1,
        widthOfNumericalPart: 0,
        prefillWithZero: false,
        restartPeriodicity: 'Yearly',
        prefix: '',
        suffix: '',
        preventDuplicates: true,
        allowZeroValuedTransactions: false,
        isOptionalByDefault: false,
        allowNarrationPerLedger: false,
        allowCommonNarration: true,
        printAfterSaving: false,
        description: item.description,
        createdBy: userId,
      });
      results.push(created);
    } else {
      results.push(existing);
    }
  }

  return results;
}

/**
 * Validate that a voucher type can be safely deleted:
 * - System voucher types (Contra, Payment, etc.) cannot be deleted.
 * - Voucher types referenced by transactions or vouchers cannot be deleted.
 */
export async function validateVoucherTypeDeletion(companyId, voucherTypeId) {
  if (!mongoose.Types.ObjectId.isValid(voucherTypeId)) {
    const err = new Error('Invalid voucher type ID format.');
    err.code = 'INVALID_VOUCHER_TYPE_ID';
    err.statusCode = 400;
    throw err;
  }

  const voucherType = await VoucherType.findOne({
    _id: voucherTypeId,
    company: companyId,
  });

  if (!voucherType) {
    const err = new Error('Voucher type not found.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (voucherType.isSystem) {
    const err = new Error(
      `Cannot delete system-defined voucher type "${voucherType.name}". Standard Tally voucher types are protected.`
    );
    err.code = 'SYSTEM_VOUCHER_TYPE_PROTECTED';
    err.statusCode = 403;
    throw err;
  }

  // Check if any transaction references this voucher type
  const referencingTransaction = await Transaction.findOne({
    company: companyId,
    $or: [
      { voucherType: voucherTypeId },
      // Check legacy lowercase type match if it's the only one for this category
      { type: voucherType.name.toLowerCase() },
    ],
  });

  if (referencingTransaction || (await Voucher.findOne({ company: companyId, voucherType: voucherTypeId }))) {
    const err = new Error(
      `Cannot delete voucher type "${voucherType.name}" because it is referenced by existing transactions.`
    );
    err.code = 'VOUCHER_TYPE_REFERENCED_IN_TRANSACTIONS';
    err.statusCode = 400;
    throw err;
  }

  return voucherType;
}

/**
 * Calculate statistical breakdown of voucher types for a company
 */
export async function calculateVoucherTypeStats(companyId) {
  const [total, systemCount, customCount, activeCount, accountingCount, inventoryCount, nonAccountingCount] =
    await Promise.all([
      VoucherType.countDocuments({ company: companyId }),
      VoucherType.countDocuments({ company: companyId, isSystem: true }),
      VoucherType.countDocuments({ company: companyId, isSystem: false }),
      VoucherType.countDocuments({ company: companyId, isActive: true }),
      VoucherType.countDocuments({ company: companyId, nature: 'Accounting' }),
      VoucherType.countDocuments({ company: companyId, nature: 'Inventory' }),
      VoucherType.countDocuments({ company: companyId, nature: 'Non-Accounting' }),
    ]);

  return {
    total,
    systemCount,
    customCount,
    activeCount,
    inactiveCount: total - activeCount,
    natureBreakdown: {
      accounting: accountingCount,
      inventory: inventoryCount,
      nonAccounting: nonAccountingCount,
    },
  };
}

/**
 * Validate numbering settings for a voucher type payload
 */
export function validateNumberingSettings(data) {
  if (data.numberingMethod && !NUMBERING_METHODS.includes(data.numberingMethod)) {
    const err = new Error(`Invalid numbering method: ${data.numberingMethod}`);
    err.code = 'INVALID_NUMBERING_METHOD';
    err.statusCode = 400;
    throw err;
  }

  if (data.category && !VOUCHER_CATEGORIES.includes(data.category)) {
    const err = new Error(`Invalid voucher category: ${data.category}`);
    err.code = 'INVALID_VOUCHER_CATEGORY';
    err.statusCode = 400;
    throw err;
  }

  if (data.restartPeriodicity && !RESTART_PERIODICITIES.includes(data.restartPeriodicity)) {
    const err = new Error(`Invalid restart periodicity: ${data.restartPeriodicity}`);
    err.code = 'INVALID_RESTART_PERIODICITY';
    err.statusCode = 400;
    throw err;
  }

  if (typeof data.startingNumber !== 'undefined') {
    const num = Number(data.startingNumber);
    if (isNaN(num) || num < 1) {
      const err = new Error('Starting number must be an integer greater than or equal to 1.');
      err.code = 'INVALID_STARTING_NUMBER';
      err.statusCode = 400;
      throw err;
    }
  }

  if (typeof data.widthOfNumericalPart !== 'undefined') {
    const width = Number(data.widthOfNumericalPart);
    if (isNaN(width) || width < 0 || width > 10) {
      const err = new Error('Width of numerical part must be between 0 and 10.');
      err.code = 'INVALID_NUMERICAL_WIDTH';
      err.statusCode = 400;
      throw err;
    }
  }
}

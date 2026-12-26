import mongoose from 'mongoose';
import BranchVoucherNumbering from '../models/BranchVoucherNumbering.js';
import VoucherType from '../models/VoucherType.js';
import Branch from '../models/Branch.js';
import Voucher from '../models/Voucher.js';

/**
 * Get or list all branch voucher numbering series for a company and branch.
 * Merges with predefined/custom voucher types to show configured vs default series.
 */
export async function getBranchNumberingList(companyId, branchId) {
  const branch = await Branch.findOne({ _id: branchId, company: companyId }).lean();
  if (!branch) {
    const err = new Error('Branch not found for this company.');
    err.code = 'BRANCH_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const [voucherTypes, configuredSeries] = await Promise.all([
    VoucherType.find({ company: companyId, isActive: true }).sort({ category: 1, name: 1 }).lean(),
    BranchVoucherNumbering.find({ company: companyId, branch: branchId }).lean(),
  ]);

  const seriesMap = new Map();
  configuredSeries.forEach((s) => {
    seriesMap.set(s.voucherType.toString(), s);
  });

  const merged = voucherTypes.map((vt) => {
    const existing = seriesMap.get(vt._id.toString());
    if (existing) {
      return {
        _id: existing._id,
        isCustomized: true,
        voucherType: {
          _id: vt._id,
          name: vt.name,
          category: vt.category,
          nature: vt.nature,
        },
        prefix: existing.prefix,
        startingNumber: existing.startingNumber,
        currentNextNumber: existing.currentNextNumber,
        widthOfNumericalPart: existing.widthOfNumericalPart,
        prefillWithZero: existing.prefillWithZero,
        suffix: existing.suffix,
        restartPeriodicity: existing.restartPeriodicity,
        numberingMethod: existing.numberingMethod,
        preventDuplicates: existing.preventDuplicates,
        isActive: existing.isActive,
        updatedAt: existing.updatedAt,
      };
    }

    // Default configuration inherited from VoucherType
    return {
      _id: null,
      isCustomized: false,
      voucherType: {
        _id: vt._id,
        name: vt.name,
        category: vt.category,
        nature: vt.nature,
      },
      prefix: vt.prefix || '',
      startingNumber: vt.startingNumber || 1,
      currentNextNumber: vt.startingNumber || 1,
      widthOfNumericalPart: vt.widthOfNumericalPart || 0,
      prefillWithZero: vt.prefillWithZero || false,
      suffix: vt.suffix || '',
      restartPeriodicity: vt.restartPeriodicity || 'Yearly',
      numberingMethod: vt.numberingMethod || 'Automatic',
      preventDuplicates: vt.preventDuplicates !== false,
      isActive: true,
    };
  });

  return {
    branch: {
      _id: branch._id,
      name: branch.name,
      code: branch.code,
    },
    series: merged,
  };
}

function requireWholeNumber(value, label, min, max) {
  const text = String(value ?? '').trim();
  const number = Number(text);
  if (!/^\d+$/.test(text) || number < min || number > max) {
    const err = new Error(`${label} must be a whole number from ${min} to ${max}.`);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  return number;
}

/**
 * Configure or update branch voucher numbering series for a specific voucher type.
 */
export async function configureBranchNumbering(companyId, branchId, voucherTypeId, data, userId = null) {
  const [branch, voucherType] = await Promise.all([
    Branch.findOne({ _id: branchId, company: companyId }),
    VoucherType.findOne({ _id: voucherTypeId, company: companyId }),
  ]);

  if (!branch) {
    const err = new Error('Branch not found for this company.');
    err.code = 'BRANCH_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (!voucherType) {
    const err = new Error('Voucher type not found for this company.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const {
    prefix,
    startingNumber,
    currentNextNumber,
    widthOfNumericalPart,
    prefillWithZero,
    suffix,
    restartPeriodicity,
    numberingMethod,
    preventDuplicates,
    isActive,
  } = data;

  const updateFields = {
    updatedBy: userId,
  };

  if (prefix !== undefined) updateFields.prefix = String(prefix ?? '').trim();
  if (suffix !== undefined) updateFields.suffix = String(suffix ?? '').trim();
  if (startingNumber !== undefined) {
    updateFields.startingNumber = requireWholeNumber(startingNumber, 'Starting number', 1, 9999999999);
  }
  if (currentNextNumber !== undefined) {
    updateFields.currentNextNumber = requireWholeNumber(currentNextNumber, 'Next number', 1, 9999999999);
  }
  if (widthOfNumericalPart !== undefined) {
    updateFields.widthOfNumericalPart = requireWholeNumber(widthOfNumericalPart, 'Number width', 0, 10);
  }
  if (prefillWithZero !== undefined) updateFields.prefillWithZero = !!prefillWithZero;
  if (restartPeriodicity !== undefined) updateFields.restartPeriodicity = restartPeriodicity;
  if (numberingMethod !== undefined) updateFields.numberingMethod = numberingMethod;
  if (preventDuplicates !== undefined) updateFields.preventDuplicates = !!preventDuplicates;
  if (isActive !== undefined) updateFields.isActive = !!isActive;

  const result = await BranchVoucherNumbering.findOneAndUpdate(
    { company: companyId, branch: branchId, voucherType: voucherTypeId },
    {
      $set: updateFields,
      $setOnInsert: {
        company: companyId,
        branch: branchId,
        voucherType: voucherTypeId,
        createdBy: userId,
      },
    },
    { new: true, upsert: true, runValidators: true }
  ).populate('voucherType', 'name category nature');

  return result;
}

import mongoose from 'mongoose';
import GstConfiguration from '../models/GstConfiguration.js';
import MasterSequence from '../models/MasterSequence.js';
import { billingError, resolveCounterLedger } from './invoiceBillingHelper.js';
import { escapeRegex } from '../utils/regex.js';

const GST_LEDGER_FIELDS = [
  'outputCgstLedgerId',
  'outputSgstLedgerId',
  'outputIgstLedgerId',
  'inputCgstLedgerId',
  'inputSgstLedgerId',
  'inputIgstLedgerId',
];

const RATE_FIELDS = ['gstRate', 'cgstRate', 'sgstRate', 'igstRate'];
const ROUNDING_GAP = 0.011;

function readRate(value, label, blank) {
  if (value === undefined || value === null || value === '') return blank;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw billingError(`${label} rate must be between 0 and 100.`);
  }
  return rate;
}

/** CGST + SGST and IGST must each equal the GST rate; the side that does not apply may be left at 0. */
function assertRatesConsistent({ taxType, gstRate, cgstRate, sgstRate, igstRate, applicableFor }) {
  if (taxType !== 'GST') return;
  const differs = (a, b) => Math.abs(a - b) > ROUNDING_GAP;
  const localUnused = applicableFor === 'Interstate' && cgstRate === 0 && sgstRate === 0;
  if (!localUnused && (differs(cgstRate, sgstRate) || differs(cgstRate + sgstRate, gstRate))) {
    throw billingError(
      `CGST ${cgstRate}% and SGST ${sgstRate}% must be equal and add up to the GST rate of ${gstRate}%.`,
      'INCONSISTENT_GST_RATES'
    );
  }
  const integratedUnused = applicableFor === 'Intrastate' && igstRate === 0;
  if (!integratedUnused && differs(igstRate, gstRate)) {
    throw billingError(`IGST ${igstRate}% must equal the GST rate of ${gstRate}%.`, 'INCONSISTENT_GST_RATES');
  }
}

async function assertGstLedgers(companyId, data, saved = null) {
  for (const field of GST_LEDGER_FIELDS) {
    const ledgerId = data[field]?._id || data[field];
    if (!ledgerId || String(ledgerId) === String(saved?.[field] || '')) continue;
    const [, side, tax] = field.match(/^(output|input)(Cgst|Sgst|Igst)/);
    await resolveCounterLedger(companyId, ledgerId, `${side === 'output' ? 'Output' : 'Input'} ${tax.toUpperCase()}`);
  }
}

function applyGstLedgerPopulate(query) {
  let q = query;
  for (const field of GST_LEDGER_FIELDS) {
    q = q.populate(field, 'name code');
  }
  return q;
}

/**
 * Atomically allocates next tax code (e.g. GST-0001)
 */
export async function allocateNextTaxCode(companyId) {
  if (!companyId) throw new Error('Company ID is required to allocate tax code.');

  const prefix = 'GST';
  const cId = new mongoose.Types.ObjectId(companyId);

  let seqDoc = await MasterSequence.findOneAndUpdate(
    { companyId: cId, entityType: 'GstConfiguration' },
    { $inc: { currentSequence: 1 }, $setOnInsert: { prefix } },
    { new: true, upsert: true }
  );

  let candidateNum = seqDoc.currentSequence;
  let candidateCode = `${prefix}-${String(candidateNum).padStart(4, '0')}`;

  const exists = await GstConfiguration.findOne({
    companyId: cId,
    taxCode: candidateCode,
  });

  if (exists) {
    const allDocs = await GstConfiguration.find(
      { companyId: cId },
      { taxCode: 1 }
    ).lean();
    let maxNum = candidateNum;
    for (const doc of allDocs) {
      if (doc.taxCode && doc.taxCode.startsWith(`${prefix}-`)) {
        const numPart = parseInt(doc.taxCode.split('-')[1], 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }

    const nextSeq = maxNum + 1;
    seqDoc = await MasterSequence.findOneAndUpdate(
      { companyId: cId, entityType: 'GstConfiguration' },
      { $set: { currentSequence: nextSeq } },
      { new: true, upsert: true }
    );
    candidateCode = `${prefix}-${String(nextSeq).padStart(4, '0')}`;
  }

  return candidateCode;
}

/**
 * List GST configurations
 */
export async function listGstConfigurations(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };

  if (query.status && query.status !== 'All') {
    filter.status = query.status;
  }

  if (query.taxType && query.taxType !== 'All') {
    filter.taxType = query.taxType;
  }

  if (query.applicableFor && query.applicableFor !== 'All') {
    filter.applicableFor = { $in: [query.applicableFor, 'Both'] };
  }

  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    const regex = new RegExp(escapeRegex(term), 'i');
    filter.$or = [
      { taxName: regex },
      { taxCode: regex },
      { hsnSacCode: regex },
      { description: regex },
    ];
  }

  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 100;
  const skip = (page - 1) * limit;

  const [configs, totalCount] = await Promise.all([
    applyGstLedgerPopulate(GstConfiguration.find(filter))
      .sort({ gstRate: 1, createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    GstConfiguration.countDocuments(filter),
  ]);

  const [activeCount, inactiveCount] = await Promise.all([
    GstConfiguration.countDocuments({ companyId: cId, status: 'Active' }),
    GstConfiguration.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    gstConfigurations: configs,
    total: totalCount,
    page,
    limit,
    totalPages: Math.ceil(totalCount / limit) || 1,
    stats: {
      total: totalCount,
      active: activeCount,
      inactive: inactiveCount,
    },
  };
}

/**
 * Get single GST configuration by ID
 */
export async function getGstConfigurationById(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const config = await applyGstLedgerPopulate(
    GstConfiguration.findOne({ _id: id, companyId: cId })
  )
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!config) throw new Error('GST configuration not found.');
  return config;
}

/**
 * Create GST configuration
 */
export async function createGstConfiguration(companyId, data, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);

  if (!data.taxName || !data.taxName.trim()) {
    throw new Error('Tax name is required.');
  }

  if (data.gstRate === undefined || data.gstRate === null || isNaN(Number(data.gstRate))) {
    throw new Error('Valid GST rate percentage is required.');
  }

  const rate = readRate(data.gstRate, 'GST', 0);
  const cgst = readRate(data.cgstRate, 'CGST', rate / 2);
  const sgst = readRate(data.sgstRate, 'SGST', rate / 2);
  const igst = readRate(data.igstRate, 'IGST', rate);
  const cess = readRate(data.cessRate, 'Cess', 0);
  assertRatesConsistent({
    taxType: data.taxType || 'GST',
    gstRate: rate,
    cgstRate: cgst,
    sgstRate: sgst,
    igstRate: igst,
    applicableFor: data.applicableFor || 'Both',
  });
  await assertGstLedgers(cId, data);

  // Duplicate name check
  const duplicate = await GstConfiguration.findOne({
    companyId: cId,
    taxName: new RegExp(`^${escapeRegex(data.taxName.trim())}$`, 'i'),
  });
  if (duplicate) {
    throw new Error(`A tax configuration with the name "${data.taxName.trim()}" already exists.`);
  }

  let code = data.taxCode?.trim();
  if (!code) {
    code = await allocateNextTaxCode(cId);
  } else {
    code = code.toUpperCase();
    const codeDup = await GstConfiguration.findOne({ companyId: cId, taxCode: code });
    if (codeDup) {
      throw new Error(`Tax configuration code "${code}" already exists.`);
    }
  }

  const newConfig = new GstConfiguration({
    companyId: cId,
    taxCode: code,
    taxName: data.taxName.trim(),
    taxType: data.taxType || 'GST',
    gstRate: rate,
    cgstRate: cgst,
    sgstRate: sgst,
    igstRate: igst,
    cessRate: cess,
    applicableFor: data.applicableFor || 'Both',
    hsnSacCode: data.hsnSacCode?.trim() || '',
    isRcmApplicable: Boolean(data.isRcmApplicable),
    outputCgstLedgerId: data.outputCgstLedgerId || null,
    outputSgstLedgerId: data.outputSgstLedgerId || null,
    outputIgstLedgerId: data.outputIgstLedgerId || null,
    inputCgstLedgerId: data.inputCgstLedgerId || null,
    inputSgstLedgerId: data.inputSgstLedgerId || null,
    inputIgstLedgerId: data.inputIgstLedgerId || null,
    effectiveDate: data.effectiveDate ? new Date(data.effectiveDate) : new Date(),
    status: data.status || 'Active',
    description: data.description?.trim() || '',
    createdBy: userId,
    updatedBy: userId,
  });

  await newConfig.save();
  return applyGstLedgerPopulate(GstConfiguration.findById(newConfig._id)).lean();
}

/**
 * Update GST configuration
 */
export async function updateGstConfiguration(companyId, id, updateData, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const config = await GstConfiguration.findOne({ _id: id, companyId: cId });
  if (!config) throw new Error('GST configuration not found.');
  await assertGstLedgers(cId, updateData, config);

  if (updateData.taxName && updateData.taxName.trim()) {
    const duplicate = await GstConfiguration.findOne({
      companyId: cId,
      _id: { $ne: id },
      taxName: new RegExp(`^${escapeRegex(updateData.taxName.trim())}$`, 'i'),
    });
    if (duplicate) {
      throw new Error(`A tax configuration with the name "${updateData.taxName.trim()}" already exists.`);
    }
    config.taxName = updateData.taxName.trim();
  }

  if (updateData.gstRate !== undefined) {
    const rate = readRate(updateData.gstRate, 'GST', config.gstRate);
    config.gstRate = rate;
    if (updateData.cgstRate === undefined) config.cgstRate = rate / 2;
    if (updateData.sgstRate === undefined) config.sgstRate = rate / 2;
    if (updateData.igstRate === undefined) config.igstRate = rate;
  }

  if (updateData.cgstRate !== undefined) config.cgstRate = readRate(updateData.cgstRate, 'CGST', 0);
  if (updateData.sgstRate !== undefined) config.sgstRate = readRate(updateData.sgstRate, 'SGST', 0);
  if (updateData.igstRate !== undefined) config.igstRate = readRate(updateData.igstRate, 'IGST', 0);
  if (updateData.cessRate !== undefined) config.cessRate = readRate(updateData.cessRate, 'Cess', 0);
  if (updateData.taxType) config.taxType = updateData.taxType;
  if (updateData.applicableFor) config.applicableFor = updateData.applicableFor;
  if ([...RATE_FIELDS, 'applicableFor', 'taxType'].some((field) => config.isModified(field))) {
    assertRatesConsistent(config);
  }
  if (updateData.hsnSacCode !== undefined) config.hsnSacCode = updateData.hsnSacCode?.trim() || '';
  if (updateData.isRcmApplicable !== undefined) config.isRcmApplicable = Boolean(updateData.isRcmApplicable);
  if (updateData.outputCgstLedgerId !== undefined) config.outputCgstLedgerId = updateData.outputCgstLedgerId || null;
  if (updateData.outputSgstLedgerId !== undefined) config.outputSgstLedgerId = updateData.outputSgstLedgerId || null;
  if (updateData.outputIgstLedgerId !== undefined) config.outputIgstLedgerId = updateData.outputIgstLedgerId || null;
  if (updateData.inputCgstLedgerId !== undefined) config.inputCgstLedgerId = updateData.inputCgstLedgerId || null;
  if (updateData.inputSgstLedgerId !== undefined) config.inputSgstLedgerId = updateData.inputSgstLedgerId || null;
  if (updateData.inputIgstLedgerId !== undefined) config.inputIgstLedgerId = updateData.inputIgstLedgerId || null;
  if (updateData.effectiveDate) config.effectiveDate = new Date(updateData.effectiveDate);
  if (updateData.status) config.status = updateData.status;
  if (updateData.description !== undefined) config.description = updateData.description?.trim() || '';

  config.updatedBy = userId;
  await config.save();
  return applyGstLedgerPopulate(GstConfiguration.findById(config._id)).lean();
}

/**
 * Toggle status
 */
export async function toggleGstConfigurationStatus(companyId, id, newStatus = null, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const config = await GstConfiguration.findOne({ _id: id, companyId: cId });
  if (!config) throw new Error('GST configuration not found.');

  config.status = newStatus || (config.status === 'Active' ? 'Inactive' : 'Active');
  config.updatedBy = userId;
  await config.save();
  return applyGstLedgerPopulate(GstConfiguration.findById(config._id)).lean();
}

/**
 * Delete GST configuration
 */
export async function deleteGstConfiguration(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const config = await GstConfiguration.findOne({ _id: id, companyId: cId });
  if (!config) throw new Error('GST configuration not found.');

  await GstConfiguration.findByIdAndDelete(id);
  return { success: true, message: `GST configuration ${config.taxCode} deleted.` };
}

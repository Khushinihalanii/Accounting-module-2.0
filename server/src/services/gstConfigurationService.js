import mongoose from 'mongoose';
import GstConfiguration from '../models/GstConfiguration.js';
import MasterSequence from '../models/MasterSequence.js';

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
    const regex = new RegExp(term, 'i');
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
    GstConfiguration.find(filter)
      .populate('outputCgstLedgerId', 'name code')
      .populate('outputSgstLedgerId', 'name code')
      .populate('outputIgstLedgerId', 'name code')
      .populate('inputCgstLedgerId', 'name code')
      .populate('inputSgstLedgerId', 'name code')
      .populate('inputIgstLedgerId', 'name code')
      .sort({ gstRate: 1, createdAt: -1 })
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
  const config = await GstConfiguration.findOne({ _id: id, companyId: cId })
    .populate('outputCgstLedgerId', 'name code')
    .populate('outputSgstLedgerId', 'name code')
    .populate('outputIgstLedgerId', 'name code')
    .populate('inputCgstLedgerId', 'name code')
    .populate('inputSgstLedgerId', 'name code')
    .populate('inputIgstLedgerId', 'name code')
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

  const rate = Number(data.gstRate);

  // Duplicate name check
  const duplicate = await GstConfiguration.findOne({
    companyId: cId,
    taxName: new RegExp(`^${data.taxName.trim()}$`, 'i'),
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

  const cgst = data.cgstRate !== undefined && data.cgstRate !== '' ? Number(data.cgstRate) : rate / 2;
  const sgst = data.sgstRate !== undefined && data.sgstRate !== '' ? Number(data.sgstRate) : rate / 2;
  const igst = data.igstRate !== undefined && data.igstRate !== '' ? Number(data.igstRate) : rate;
  const cess = Number(data.cessRate) || 0;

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
  return newConfig;
}

/**
 * Update GST configuration
 */
export async function updateGstConfiguration(companyId, id, updateData, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const config = await GstConfiguration.findOne({ _id: id, companyId: cId });
  if (!config) throw new Error('GST configuration not found.');

  if (updateData.taxName && updateData.taxName.trim()) {
    const duplicate = await GstConfiguration.findOne({
      companyId: cId,
      _id: { $ne: id },
      taxName: new RegExp(`^${updateData.taxName.trim()}$`, 'i'),
    });
    if (duplicate) {
      throw new Error(`A tax configuration with the name "${updateData.taxName.trim()}" already exists.`);
    }
    config.taxName = updateData.taxName.trim();
  }

  if (updateData.gstRate !== undefined) {
    const rate = Number(updateData.gstRate);
    config.gstRate = rate;
    if (updateData.cgstRate === undefined) config.cgstRate = rate / 2;
    if (updateData.sgstRate === undefined) config.sgstRate = rate / 2;
    if (updateData.igstRate === undefined) config.igstRate = rate;
  }

  if (updateData.cgstRate !== undefined) config.cgstRate = Number(updateData.cgstRate) || 0;
  if (updateData.sgstRate !== undefined) config.sgstRate = Number(updateData.sgstRate) || 0;
  if (updateData.igstRate !== undefined) config.igstRate = Number(updateData.igstRate) || 0;
  if (updateData.cessRate !== undefined) config.cessRate = Number(updateData.cessRate) || 0;
  if (updateData.taxType) config.taxType = updateData.taxType;
  if (updateData.applicableFor) config.applicableFor = updateData.applicableFor;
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
  return config;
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
  return config;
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

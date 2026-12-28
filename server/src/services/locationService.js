import mongoose from 'mongoose';
import Location from '../models/Location.js';
import Branch from '../models/Branch.js';
import MasterSequence from '../models/MasterSequence.js';
import { escapeRegex } from '../utils/regex.js';
import { sanitizeScalarFilter, assertScopedRefExists } from '../utils/dto.js';

/**
 * Atomically allocates next location code (e.g. LOC-0001)
 */
export async function allocateNextLocationCode(companyId) {
  if (!companyId) throw new Error('Company ID is required to allocate location code.');

  const prefix = 'LOC';
  const cId = new mongoose.Types.ObjectId(companyId);

  let seqDoc = await MasterSequence.findOneAndUpdate(
    { companyId: cId, entityType: 'Location' },
    { $inc: { currentSequence: 1 }, $setOnInsert: { prefix } },
    { new: true, upsert: true }
  );

  let candidateNum = seqDoc.currentSequence;
  let candidateCode = `${prefix}-${String(candidateNum).padStart(4, '0')}`;

  const exists = await Location.findOne({
    companyId: cId,
    locationCode: candidateCode,
  });

  if (exists) {
    const allDocs = await Location.find(
      { companyId: cId },
      { locationCode: 1 }
    ).lean();
    let maxNum = candidateNum;
    for (const doc of allDocs) {
      if (doc.locationCode && doc.locationCode.startsWith(`${prefix}-`)) {
        const numPart = parseInt(doc.locationCode.split('-')[1], 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    }

    const nextSeq = maxNum + 1;
    seqDoc = await MasterSequence.findOneAndUpdate(
      { companyId: cId, entityType: 'Location' },
      { $set: { currentSequence: nextSeq } },
      { new: true, upsert: true }
    );
    candidateCode = `${prefix}-${String(nextSeq).padStart(4, '0')}`;
  }

  return candidateCode;
}

/**
 * List locations
 */
export async function listLocations(companyId, query = {}) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const filter = { companyId: cId };

  const statusFilter = sanitizeScalarFilter(query.status);
  if (statusFilter && statusFilter !== 'All') {
    filter.status = statusFilter;
  }

  const locationTypeFilter = sanitizeScalarFilter(query.locationType);
  if (locationTypeFilter && locationTypeFilter !== 'All') {
    filter.locationType = locationTypeFilter;
  }

  const branchFilter = sanitizeScalarFilter(query.branchId);
  if (branchFilter && branchFilter !== 'All' && mongoose.Types.ObjectId.isValid(branchFilter)) {
    filter.branchId = new mongoose.Types.ObjectId(branchFilter);
  }

  const safeState = escapeRegex(query.state);
  if (safeState && query.state.trim() !== 'All') {
    filter.state = new RegExp(safeState, 'i');
  }

  const safeSearch = escapeRegex(query.search);
  if (safeSearch) {
    const regex = new RegExp(safeSearch, 'i');
    filter.$or = [
      { locationName: regex },
      { locationCode: regex },
      { city: regex },
      { state: regex },
      { contactPerson: regex },
      { mobile: regex },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 100));
  const skip = (page - 1) * limit;

  const [locations, totalCount] = await Promise.all([
    Location.find(filter)
      .populate('branchId', 'name code')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Location.countDocuments(filter),
  ]);

  const [activeCount, inactiveCount] = await Promise.all([
    Location.countDocuments({ companyId: cId, status: 'Active' }),
    Location.countDocuments({ companyId: cId, status: 'Inactive' }),
  ]);

  return {
    locations,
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
 * Get single location by ID
 */
export async function getLocationById(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const loc = await Location.findOne({ _id: id, companyId: cId })
    .populate('branchId', 'name code')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!loc) throw new Error('Location not found.');
  return loc;
}

/**
 * Create location
 */
export async function createLocation(companyId, data, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);

  if (!data.locationName || !data.locationName.trim()) {
    throw new Error('Location name is required.');
  }

  // Duplicate name check
  const duplicate = await Location.findOne({
    companyId: cId,
    locationName: new RegExp(`^${escapeRegex(data.locationName, 200)}$`, 'i'),
  });
  if (duplicate) {
    throw new Error(`A location with the name "${data.locationName.trim()}" already exists.`);
  }

  await assertScopedRefExists(Branch, data.branchId, { company: cId }, 'Branch');

  let code = data.locationCode?.trim();
  if (!code) {
    code = await allocateNextLocationCode(cId);
  } else {
    code = code.toUpperCase();
    const codeDup = await Location.findOne({ companyId: cId, locationCode: code });
    if (codeDup) {
      throw new Error(`Location code "${code}" already exists.`);
    }
  }

  const newLoc = new Location({
    companyId: cId,
    branchId: data.branchId || null,
    locationCode: code,
    locationName: data.locationName.trim(),
    locationType: data.locationType || 'Warehouse',
    address: data.address?.trim() || '',
    city: data.city?.trim() || '',
    district: data.district?.trim() || '',
    state: data.state?.trim() || '',
    pincode: data.pincode?.trim() || '',
    contactPerson: data.contactPerson?.trim() || '',
    mobile: data.mobile?.trim() || '',
    email: data.email?.trim() || '',
    gstin: data.gstin?.trim()?.toUpperCase() || '',
    status: data.status || 'Active',
    description: data.description?.trim() || '',
    createdBy: userId,
    updatedBy: userId,
  });

  await newLoc.save();
  return newLoc;
}

/**
 * Update location
 */
export async function updateLocation(companyId, id, updateData, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const loc = await Location.findOne({ _id: id, companyId: cId });
  if (!loc) throw new Error('Location not found.');

  if (updateData.locationName && updateData.locationName.trim()) {
    const duplicate = await Location.findOne({
      companyId: cId,
      _id: { $ne: id },
      locationName: new RegExp(`^${escapeRegex(updateData.locationName, 200)}$`, 'i'),
    });
    if (duplicate) {
      throw new Error(`A location with the name "${updateData.locationName.trim()}" already exists.`);
    }
    loc.locationName = updateData.locationName.trim();
  }

  if (updateData.branchId !== undefined) {
    await assertScopedRefExists(Branch, updateData.branchId, { company: cId }, 'Branch');
    loc.branchId = updateData.branchId || null;
  }
  if (updateData.locationType) loc.locationType = updateData.locationType;
  if (updateData.address !== undefined) loc.address = updateData.address?.trim() || '';
  if (updateData.city !== undefined) loc.city = updateData.city?.trim() || '';
  if (updateData.district !== undefined) loc.district = updateData.district?.trim() || '';
  if (updateData.state !== undefined) loc.state = updateData.state?.trim() || '';
  if (updateData.pincode !== undefined) loc.pincode = updateData.pincode?.trim() || '';
  if (updateData.contactPerson !== undefined) loc.contactPerson = updateData.contactPerson?.trim() || '';
  if (updateData.mobile !== undefined) loc.mobile = updateData.mobile?.trim() || '';
  if (updateData.email !== undefined) loc.email = updateData.email?.trim() || '';
  if (updateData.gstin !== undefined) loc.gstin = updateData.gstin?.trim()?.toUpperCase() || '';
  if (updateData.status) loc.status = updateData.status;
  if (updateData.description !== undefined) loc.description = updateData.description?.trim() || '';

  loc.updatedBy = userId;
  await loc.save();
  return loc;
}

/**
 * Toggle status
 */
export async function toggleLocationStatus(companyId, id, newStatus = null, userId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const loc = await Location.findOne({ _id: id, companyId: cId });
  if (!loc) throw new Error('Location not found.');

  loc.status = newStatus || (loc.status === 'Active' ? 'Inactive' : 'Active');
  loc.updatedBy = userId;
  await loc.save();
  return loc;
}

/**
 * Delete location
 */
export async function deleteLocation(companyId, id) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const loc = await Location.findOne({ _id: id, companyId: cId });
  if (!loc) throw new Error('Location not found.');

  await Location.findByIdAndDelete(id);
  return { success: true, message: `Location ${loc.locationCode} deleted.` };
}

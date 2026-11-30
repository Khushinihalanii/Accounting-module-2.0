import mongoose from 'mongoose';
import Contact from '../models/Contact.js';
import Ledger from '../models/Ledger.js';
import MasterSequence from '../models/MasterSequence.js';

/**
 * Generate next sequential contact code (e.g. CNT-0001)
 */
export async function getNextContactCode(companyId) {
  const seqDoc = await MasterSequence.findOneAndUpdate(
    { company: companyId, entity: 'contact_master' },
    { $inc: { lastNumber: 1 } },
    { new: true, upsert: true }
  );

  const num = String(seqDoc.lastNumber).padStart(4, '0');
  return `CNT-${num}`;
}

/**
 * Create a new Contact record
 */
export async function createContact(companyId, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);

  let contactCode = (data.contactCode || '').trim().toUpperCase();
  if (!contactCode) {
    contactCode = await getNextContactCode(companyId);
  }

  // Check unique code
  const existing = await Contact.findOne({ company: compId, contactCode });
  if (existing) {
    const err = new Error(`Contact code "${contactCode}" is already in use.`);
    err.code = 'DUPLICATE_CONTACT_CODE';
    err.statusCode = 409;
    throw err;
  }

  let partyName = (data.linkedPartyName || '').trim();
  let partyType = data.linkedPartyType || 'Other';

  if (data.linkedParty && mongoose.Types.ObjectId.isValid(data.linkedParty)) {
    const partyLedger = await Ledger.findOne({ _id: data.linkedParty, company: compId });
    if (partyLedger) {
      partyName = partyLedger.name;
      const accType = (partyLedger.accountType || '').toLowerCase();
      if (accType === 'customer') partyType = 'Customer';
      else if (accType === 'vendor') partyType = 'Vendor';
      else if (accType === 'contractor') partyType = 'Contractor';
      else if (accType === 'transporter') partyType = 'Transporter';
      else if (accType === 'agent') partyType = 'Agent';
    }
  }

  // If this contact is marked primary, unset other primaries for this party
  if (data.isPrimary && data.linkedParty) {
    await Contact.updateMany(
      { company: compId, linkedParty: data.linkedParty, isPrimary: true },
      { $set: { isPrimary: false } }
    );
  }

  const contact = new Contact({
    company: compId,
    branch: data.branch || null,
    contactCode,
    name: (data.name || '').trim(),
    designation: (data.designation || '').trim(),
    department: (data.department || '').trim(),
    linkedParty: data.linkedParty || null,
    linkedPartyName: partyName,
    linkedPartyType: partyType,
    mobile: (data.mobile || '').trim(),
    alternateMobile: (data.alternateMobile || '').trim(),
    email: (data.email || '').trim().toLowerCase(),
    address: data.address || {},
    isPrimary: Boolean(data.isPrimary),
    status: data.status || 'active',
    notes: (data.notes || '').trim(),
    createdBy: userId,
    updatedBy: userId,
  });

  return await contact.save();
}

/**
 * List contacts with search, pagination and filters
 */
export async function listContacts(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const filter = { company: compId };

  if (query.branch) {
    filter.branch = query.branch;
  }
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }
  if (query.linkedPartyType && query.linkedPartyType !== 'all') {
    filter.linkedPartyType = query.linkedPartyType;
  }
  if (query.linkedParty) {
    filter.linkedParty = query.linkedParty;
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    filter.$or = [
      { name: { $regex: s, $options: 'i' } },
      { contactCode: { $regex: s, $options: 'i' } },
      { mobile: { $regex: s, $options: 'i' } },
      { email: { $regex: s, $options: 'i' } },
      { designation: { $regex: s, $options: 'i' } },
      { linkedPartyName: { $regex: s, $options: 'i' } },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [contacts, total] = await Promise.all([
    Contact.find(filter)
      .populate('branch', 'name code')
      .populate('linkedParty', 'name code accountType')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Contact.countDocuments(filter),
  ]);

  return {
    contacts,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  };
}

/**
 * Get single contact by ID
 */
export async function getContactById(companyId, id) {
  return await Contact.findOne({ _id: id, company: companyId })
    .populate('branch', 'name code')
    .populate('linkedParty', 'name code accountType')
    .lean();
}

/**
 * Update existing contact
 */
export async function updateContact(companyId, id, data, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const contact = await Contact.findOne({ _id: id, company: compId });

  if (!contact) {
    const err = new Error('Contact record not found.');
    err.code = 'CONTACT_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (data.contactCode) {
    const newCode = data.contactCode.trim().toUpperCase();
    if (newCode !== contact.contactCode) {
      const dup = await Contact.findOne({ company: compId, _id: { $ne: id }, contactCode: newCode });
      if (dup) {
        const err = new Error(`Contact code "${newCode}" is already in use.`);
        err.code = 'DUPLICATE_CONTACT_CODE';
        err.statusCode = 409;
        throw err;
      }
      contact.contactCode = newCode;
    }
  }

  if (data.name !== undefined) contact.name = data.name.trim();
  if (data.designation !== undefined) contact.designation = data.designation.trim();
  if (data.department !== undefined) contact.department = data.department.trim();
  if (data.mobile !== undefined) contact.mobile = data.mobile.trim();
  if (data.alternateMobile !== undefined) contact.alternateMobile = data.alternateMobile.trim();
  if (data.email !== undefined) contact.email = data.email.trim().toLowerCase();
  if (data.address !== undefined) contact.address = data.address;
  if (data.status !== undefined) contact.status = data.status;
  if (data.notes !== undefined) contact.notes = data.notes.trim();
  if (data.branch !== undefined) contact.branch = data.branch || null;

  if (data.linkedParty !== undefined) {
    contact.linkedParty = data.linkedParty || null;
    if (contact.linkedParty) {
      const partyLedger = await Ledger.findOne({ _id: contact.linkedParty, company: compId });
      if (partyLedger) {
        contact.linkedPartyName = partyLedger.name;
        const accType = (partyLedger.accountType || '').toLowerCase();
        if (accType === 'customer') contact.linkedPartyType = 'Customer';
        else if (accType === 'vendor') contact.linkedPartyType = 'Vendor';
        else if (accType === 'contractor') contact.linkedPartyType = 'Contractor';
        else if (accType === 'transporter') contact.linkedPartyType = 'Transporter';
        else if (accType === 'agent') contact.linkedPartyType = 'Agent';
      }
    } else {
      contact.linkedPartyName = '';
      contact.linkedPartyType = data.linkedPartyType || 'Other';
    }
  }

  if (data.isPrimary !== undefined) {
    contact.isPrimary = Boolean(data.isPrimary);
    if (contact.isPrimary && contact.linkedParty) {
      await Contact.updateMany(
        { company: compId, _id: { $ne: id }, linkedParty: contact.linkedParty, isPrimary: true },
        { $set: { isPrimary: false } }
      );
    }
  }

  contact.updatedBy = userId;
  return await contact.save();
}

/**
 * Delete contact
 */
export async function deleteContact(companyId, id) {
  const result = await Contact.findOneAndDelete({ _id: id, company: companyId });
  if (!result) {
    const err = new Error('Contact record not found.');
    err.code = 'CONTACT_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }
  return { deleted: true, id };
}

/**
 * Get all contacts linked to a specific party ledger
 */
export async function getPartyContacts(companyId, partyId) {
  return await Contact.find({ company: companyId, linkedParty: partyId })
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();
}

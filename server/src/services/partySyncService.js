import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Vendor from '../models/Vendor.js';
import Ledger from '../models/Ledger.js';
import MasterSequence from '../models/MasterSequence.js';
import { MASTER_CODE_CONFIG, allocateNextCode } from './codeGeneratorService.js';
import { isLedgerOfPartyType } from './ledgerService.js';
import { normalizeIndianState } from '../utils/gstUtils.js';
import { cleanName, nameKey } from '../utils/textInput.js';

const LEDGER_NAME_MAX = 120;
const LEDGER_GST_TYPES = ['Regular', 'Composition', 'Consumer', 'Unregistered', 'Unknown'];

const CUSTOMER_GST_REG_TYPES = new Set([
  'Unregistered',
  'Regular',
  'Composition',
  'Consumer',
  'SEZ',
  'Overseas',
  'Other',
]);

const VENDOR_GST_REG_TYPES = new Set([
  'Regular',
  'Composition',
  'Consumer',
  'Unregistered',
  'Overseas',
  'Unknown',
]);

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getPartyModelConfig(accountType) {
  if (accountType === 'Customer') {
    return {
      targetType: 'Customer',
      Model: Customer,
      nameField: 'customerName',
      codeField: 'customerCode',
      label: 'customer',
      defaultBalanceType: 'Dr',
    };
  }
  if (accountType === 'Vendor') {
    return {
      targetType: 'Vendor',
      Model: Vendor,
      nameField: 'vendorName',
      codeField: 'vendorCode',
      label: 'vendor',
      defaultBalanceType: 'Cr',
    };
  }
  return null;
}

/** Name of a party's ledger. With a code: the form used when the plain name is already taken. */
export function partyLedgerName(partyName, partyCode = '') {
  const suffix = partyCode ? ` (${partyCode})` : '';
  return `${cleanName(partyName).slice(0, LEDGER_NAME_MAX - suffix.length).trim()}${suffix}`;
}

/** True when PAN or GSTIN is known on both sides and shows two different businesses. */
export function isDifferentBusiness(a, b) {
  const differ = (x, y) => Boolean(x && y && String(x).trim().toUpperCase() !== String(y).trim().toUpperCase());
  return differ(a.pan, b.pan) || differ(a.gstin, b.gstin);
}

function toLedgerGstType(partyGstType) {
  if (partyGstType === 'SEZ' || partyGstType === 'Other') return 'Regular';
  return LEDGER_GST_TYPES.includes(partyGstType) ? partyGstType : 'Unregistered';
}

/** A buyer's requested credit limit counts in the books only after it is approved. */
function isCreditLimitAwaitingApproval(party) {
  return ['Pending', 'Rejected'].includes(party.creditLimitApprovalStatus);
}

/** The party's own ledger, or null when the link is missing, broken or points to another kind of ledger. */
async function getOwnLedger(companyId, party, partyType) {
  if (!party?.linkedLedgerId) return null;
  const ledger = await Ledger.findOne({ _id: party.linkedLedgerId, company: companyId }).lean();
  return (await isLedgerOfPartyType(companyId, ledger, partyType)) ? ledger : null;
}

/** Party with the same GSTIN or name that has no customer/vendor ledger of its own yet. */
async function findPartyWithoutLedger(companyId, targetType, mapped) {
  const { Model, nameField } = getPartyModelConfig(targetType);
  const matches = [];
  if (mapped.gstin) matches.push({ gstin: mapped.gstin });
  if (mapped[nameField]) {
    matches.push({ [nameField]: { $regex: new RegExp(`^${escapeRegex(mapped[nameField])}$`, 'i') } });
  }
  for (const match of matches) {
    for (const party of await Model.find({ companyId, ...match }).lean()) {
      if (isDifferentBusiness(party, mapped)) continue;
      if (!(await getOwnLedger(companyId, party, targetType))) return party;
    }
  }
  return null;
}

/**
 * Scan existing customers in the company to find the highest sequential CUST-XXXX number.
 */
async function getHighestExistingCustomerNumber(companyId) {
  const prefix = 'CUST';
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');

  const customers = await Customer.find(
    { companyId, customerCode: { $regex: regex } },
    { customerCode: 1 }
  ).lean();

  let maxNum = 0;
  for (const c of customers) {
    const match = c.customerCode?.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum;
}

/**
 * Preview the next available sequential Customer Code without incrementing the persistent sequence.
 * Format: CUST-0001, CUST-0002, etc.
 */
export async function getNextCustomerCode(companyId) {
  const prefix = 'CUST';
  const [seqDoc, maxExisting] = await Promise.all([
    MasterSequence.findOne({ companyId, entityType: 'Customer' }).lean(),
    getHighestExistingCustomerNumber(companyId),
  ]);

  const currentMax = Math.max(seqDoc?.currentSequence || 0, maxExisting);
  const nextNum = currentMax + 1;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

/**
 * Atomically allocate and lock the next sequential Customer Code for creation.
 */
export async function allocateNextCustomerCode(companyId) {
  const prefix = 'CUST';
  const maxExisting = await getHighestExistingCustomerNumber(companyId);

  await MasterSequence.updateOne(
    { companyId, entityType: 'Customer' },
    {
      $setOnInsert: {
        prefix,
        currentSequence: maxExisting,
      },
    },
    { upsert: true }
  );

  const updatedSeq = await MasterSequence.findOneAndUpdate(
    { companyId, entityType: 'Customer' },
    {
      $set: { prefix },
      $inc: { currentSequence: 1 },
    },
    { new: true, upsert: true }
  );

  let finalNum = updatedSeq.currentSequence;
  if (finalNum <= maxExisting) {
    finalNum = maxExisting + 1;
    await MasterSequence.updateOne(
      { companyId, entityType: 'Customer' },
      { $set: { currentSequence: finalNum } }
    );
  }

  return `${prefix}-${String(finalNum).padStart(4, '0')}`;
}

function normalizePartyGstRegistrationType(rawType, targetType) {
  const clean = (rawType || '').trim();
  if (targetType === 'Customer') {
    if (CUSTOMER_GST_REG_TYPES.has(clean)) return clean;
    if (clean === 'Unknown') return 'Unregistered';
    return 'Unregistered';
  }
  if (VENDOR_GST_REG_TYPES.has(clean)) return clean;
  if (clean === 'SEZ' || clean === 'Other') return 'Regular';
  return 'Unregistered';
}

/**
 * Map an Accounts Master Ledger document onto Customer/Vendor Party Master fields.
 */
export function buildPartyFieldsFromLedger(ledger, targetType) {
  const mailing = ledger.mailingDetails || {};
  const tax = ledger.taxDetails || {};
  const banking = ledger.bankingDetails || {};

  const gstin = (tax.gstin || '').trim().toUpperCase().slice(0, 15);
  const pan = (
    (tax.panNumber || '').trim().toUpperCase() ||
    (gstin.length >= 12 ? gstin.substring(2, 12) : '')
  ).slice(0, 10);

  const rawState = (mailing.state || '').trim();
  const stateInfo = normalizeIndianState(rawState, gstin);
  const state = (stateInfo.name || rawState).slice(0, 100);
  const stateCode = (
    stateInfo.code ||
    (gstin.length >= 2 && /^\d{2}$/.test(gstin.slice(0, 2)) ? gstin.slice(0, 2) : '')
  ).slice(0, 10);

  const defaultBalType = targetType === 'Customer' ? 'Dr' : 'Cr';
  const balType = ['Dr', 'Cr'].includes(ledger.openingBalanceType) ? ledger.openingBalanceType : defaultBalType;
  const partyName = (ledger.name || '').trim().slice(0, 150);

  const shared = {
    branchId: ledger.branch || null,
    legalName: (tax.legalName || ledger.alias || '').trim().slice(0, 150),
    contactPerson: (mailing.contactPerson || '').trim().slice(0, 100),
    mobile: (mailing.mobile || mailing.phone || '').trim().slice(0, 20),
    alternateMobile: (mailing.alternateNumber || '').trim().slice(0, 20),
    email: (mailing.email || '').trim().toLowerCase().slice(0, 120),
    website: (mailing.website || '').trim().slice(0, 150),
    address: (mailing.address || '').trim().slice(0, 250),
    addressLine2: (mailing.addressLine2 || '').trim().slice(0, 250),
    city: (mailing.city || '').trim().slice(0, 100),
    state,
    stateCode,
    pinCode: (mailing.pincode || '').trim().slice(0, targetType === 'Vendor' ? 15 : 20),
    country: (mailing.country || 'India').trim().slice(0, targetType === 'Vendor' ? 60 : 100),
    gstRegistrationType: normalizePartyGstRegistrationType(tax.gstRegistrationType, targetType),
    gstin,
    pan,
    linkedLedgerId: ledger._id,
    openingBalance: Math.max(0, Number(ledger.openingBalance) || 0),
    openingBalanceType: balType,
    creditLimit: Math.max(0, Number(ledger.creditLimit) || 0),
    creditPeriod: Math.max(0, parseInt(ledger.defaultCreditPeriod, 10) || 0),
    paymentTerms: (ledger.paymentTerms || '').trim().slice(0, 100),
    bankName: (banking.bankName || '').trim().slice(0, 100),
    accountHolderName: (banking.accountHolderName || '').trim().slice(0, 100),
    accountNumber: (banking.accountNumber || '').trim().slice(0, 30),
    ifscCode: (banking.ifscCode || '').trim().toUpperCase().slice(0, 15),
    bankBranch: (banking.branchName || '').trim().slice(0, 100),
    status: ledger.isActive === false ? 'Inactive' : 'Active',
  };

  if (targetType === 'Customer') {
    return {
      ...shared,
      customerName: partyName,
    };
  }

  return {
    ...shared,
    vendorName: partyName,
    tdsApplicable: Boolean(tax.isTdsApplicable),
    tdsSection: (tax.tdsSection || '').trim().slice(0, 30),
  };
}

/**
 * Validate before creating/updating a Customer/Vendor-classified ledger that its GSTIN
 * does not collide with another party linked to a different ledger.
 */
export async function validatePartyLedgerConflicts(companyId, { accountType, gstin, excludeLedgerId = null }) {
  const config = getPartyModelConfig(accountType);
  if (!config) return;

  const cleanGstin = (gstin || '').trim().toUpperCase();
  if (!cleanGstin) return;

  const { Model, nameField, codeField, label } = config;
  const existing = await Model.findOne({ companyId, gstin: cleanGstin }).lean();
  if (!existing) return;

  if (existing.linkedLedgerId && (!excludeLedgerId || String(existing.linkedLedgerId) !== String(excludeLedgerId))) {
    if (await getOwnLedger(companyId, existing, accountType)) {
      const err = new Error(
        `GSTIN "${cleanGstin}" is already linked to another ${label} "${existing[nameField]}" (${existing[codeField]}).`
      );
      err.statusCode = 409;
      err.code = 'DUPLICATE_GSTIN';
      throw err;
    }
  }
}

async function allocateCodeForParty(companyId, branchId, targetType) {
  if (targetType === 'Customer') {
    return await allocateNextCustomerCode(companyId);
  }
  const result = await allocateNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Party,
    model: Vendor,
  });
  return result.code;
}

/**
 * Details a ledger cannot hold exactly as the party does: a long or shared name (the ledger then
 * carries a shortened name or the party code), SEZ registration, a credit limit awaiting approval.
 */
function keepPartyOnlyDetails(existing, mapped) {
  const kept = {};
  const nameField = mapped.vendorName !== undefined ? 'vendorName' : 'customerName';
  const code = existing.vendorCode || existing.customerCode;
  const ledgerForms = [partyLedgerName(existing[nameField]), partyLedgerName(existing[nameField], code)].map(nameKey);
  const ledgerName = nameKey(mapped[nameField]);
  if (ledgerName !== nameKey(existing[nameField]) && ledgerForms.includes(ledgerName)) kept[nameField] = existing[nameField];
  if (existing.gstRegistrationType && toLedgerGstType(existing.gstRegistrationType) === mapped.gstRegistrationType) {
    kept.gstRegistrationType = existing.gstRegistrationType;
  }
  if (isCreditLimitAwaitingApproval(existing)) kept.creditLimit = existing.creditLimit;
  return kept;
}

/**
 * Merge mapped ledger fields onto an existing unlinked party without blindly
 * erasing pre-existing party-specific contact/tax details when ledger values are empty.
 */
function buildUpdatePayloadForExistingParty(existing, mapped, { wasUnlinked }) {
  if (!wasUnlinked) {
    return { ...mapped, ...keepPartyOnlyDetails(existing, mapped) };
  }

  const preserveIfBlankKeys = [
    'legalName',
    'contactPerson',
    'mobile',
    'alternateMobile',
    'email',
    'website',
    'address',
    'addressLine2',
    'city',
    'state',
    'stateCode',
    'pinCode',
    'gstin',
    'pan',
    'paymentTerms',
    'bankName',
    'accountHolderName',
    'accountNumber',
    'ifscCode',
    'bankBranch',
  ];

  const merged = { ...mapped, ...keepPartyOnlyDetails(existing, mapped) };
  if (!merged.branchId && existing.branchId) {
    merged.branchId = existing.branchId;
  }
  if ((!merged.gstin && existing.gstin) && merged.gstRegistrationType === 'Unregistered' && existing.gstRegistrationType) {
    merged.gstRegistrationType = existing.gstRegistrationType;
  }
  if (!merged.openingBalance && existing.openingBalance) {
    merged.openingBalance = existing.openingBalance;
    merged.openingBalanceType = existing.openingBalanceType;
  }
  if (!merged.creditLimit && existing.creditLimit) {
    merged.creditLimit = existing.creditLimit;
  }
  if (!merged.creditPeriod && existing.creditPeriod) {
    merged.creditPeriod = existing.creditPeriod;
  }

  for (const key of preserveIfBlankKeys) {
    if (!merged[key] && existing[key]) {
      merged[key] = existing[key];
    }
  }

  return merged;
}

async function syncSinglePartyTarget(ledger, targetType, { userId = null } = {}) {
  const config = getPartyModelConfig(targetType);
  if (!config) return null;

  const { Model, codeField, label } = config;
  const companyId = ledger.company;
  const mapped = buildPartyFieldsFromLedger(ledger, targetType);

  await validatePartyLedgerConflicts(companyId, {
    accountType: targetType,
    gstin: mapped.gstin,
    excludeLedgerId: ledger._id,
  });

  // 1. Direct authoritative link by linkedLedgerId
  let existing = await Model.findOne({ companyId, linkedLedgerId: ledger._id }).lean();
  let wasUnlinked = false;

  // 2. Fallback match to a party without its own ledger by GSTIN or exact case-insensitive name
  if (!existing) {
    existing = await findPartyWithoutLedger(companyId, targetType, mapped);
    wasUnlinked = Boolean(existing);
  }

  if (existing) {
    const updateData = buildUpdatePayloadForExistingParty(existing, mapped, { wasUnlinked });
    updateData.updatedBy = userId || existing.updatedBy || null;

    await Model.updateOne(
      { _id: existing._id, companyId },
      { $set: updateData },
      { runValidators: true }
    );

    return await Model.findOne({ _id: existing._id, companyId }).lean();
  }

  // 3. Create new linked party record with atomic sequential code allocation
  let assignedCode = await allocateCodeForParty(companyId, ledger.branch || null, targetType);
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const payload = {
        ...mapped,
        companyId,
        [codeField]: assignedCode,
        ...(targetType === 'Vendor' ? { partyRole: 'Supplier', vendorType: 'Regular' } : { customerType: 'Regular' }),
        createdBy: userId,
        updatedBy: userId,
      };
      const doc = new Model(payload);
      const saved = await doc.save();
      return saved.toObject();
    } catch (err) {
      if (err?.code === 11000 && err?.keyPattern?.[codeField] && attempt < maxAttempts) {
        assignedCode = await allocateCodeForParty(companyId, ledger.branch || null, targetType);
        continue;
      }
      if (err?.code === 11000 && err?.keyPattern?.gstin) {
        const conflictErr = new Error(
          `Another ${label} with GSTIN "${mapped.gstin}" already exists in this company.`
        );
        conflictErr.statusCode = 409;
        conflictErr.code = 'DUPLICATE_GSTIN';
        throw conflictErr;
      }
      throw err;
    }
  }

  throw new Error(`Failed to allocate a unique ${label} code during ledger synchronization.`);
}

async function deactivateLinkedPartiesForLedger(companyId, ledgerId, userId = null, excludeType = null) {
  const tasks = [];
  if (excludeType !== 'Customer') {
    tasks.push(
      Customer.updateMany(
        { companyId, linkedLedgerId: ledgerId, status: { $ne: 'Inactive' } },
        { $set: { status: 'Inactive', ...(userId ? { updatedBy: userId } : {}) } }
      )
    );
  }
  if (excludeType !== 'Vendor') {
    tasks.push(
      Vendor.updateMany(
        { companyId, linkedLedgerId: ledgerId, status: { $ne: 'Inactive' } },
        { $set: { status: 'Inactive', ...(userId ? { updatedBy: userId } : {}) } }
      )
    );
  }
  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

/**
 * Synchronize an Accounts Master Ledger record to Customer / Vendor Party Master.
 * - Customer -> creates/links/updates Customer and deactivates any stale linked Vendor.
 * - Vendor -> creates/links/updates Vendor and deactivates any stale linked Customer.
 * - Other account types -> deactivates any previously linked Customer/Vendor while preserving history.
 */
export async function syncLedgerToPartyMaster(ledger, { previousAccountType = null, userId = null } = {}) {
  if (!ledger || !ledger._id || !ledger.company) return null;

  const companyId = ledger.company;
  const currentType = ledger.accountType;

  if (currentType === 'Customer') {
    const syncedCustomer = await syncSinglePartyTarget(ledger, 'Customer', { userId });
    if (previousAccountType === 'Vendor' || !previousAccountType) {
      await deactivateLinkedPartiesForLedger(companyId, ledger._id, userId, 'Customer');
    }
    return { partyType: 'Customer', party: syncedCustomer };
  }

  if (currentType === 'Vendor') {
    const syncedVendor = await syncSinglePartyTarget(ledger, 'Vendor', { userId });
    if (previousAccountType === 'Customer' || !previousAccountType) {
      await deactivateLinkedPartiesForLedger(companyId, ledger._id, userId, 'Vendor');
    }
    return { partyType: 'Vendor', party: syncedVendor };
  }

  if (previousAccountType === 'Customer' || previousAccountType === 'Vendor') {
    await deactivateLinkedPartiesForLedger(companyId, ledger._id, userId, null);
  }

  return null;
}

/**
 * Cleanly unlink and deactivate any Customer/Vendor records referencing a deleted Ledger
 * (only invoked after validateLedgerDeletion confirms no transactions/vouchers/bills exist).
 */
export async function unlinkPartyFromDeletedLedger(companyId, ledgerId, userId = null) {
  if (!companyId || !ledgerId) return;
  const patch = {
    linkedLedgerId: null,
    status: 'Inactive',
    ...(userId ? { updatedBy: userId } : {}),
  };
  await Promise.all([
    Customer.updateMany({ companyId, linkedLedgerId: ledgerId }, { $set: patch }),
    Vendor.updateMany({ companyId, linkedLedgerId: ledgerId }, { $set: patch }),
  ]);
}

/**
 * True when an edit of a party changes the opening balance that its linked ledger carries in the
 * books. Only users who may edit ledgers can do that.
 */
export function resolveOpeningChange(existing, data, canEditOpeningBalance) {
  const changed =
    (data.openingBalance !== undefined && Number(data.openingBalance || 0) !== Number(existing.openingBalance || 0)) ||
    (data.openingBalanceType !== undefined && data.openingBalanceType !== existing.openingBalanceType);
  if (changed && !canEditOpeningBalance && (existing.linkedLedgerId || data.linkedLedgerId)) {
    const err = new Error('You need permission to edit ledgers to change the opening balance.');
    err.code = 'FORBIDDEN';
    err.statusCode = 403;
    throw err;
  }
  return changed;
}

/** Ledger fields that come from the party master (everything except name, code, group, opening and status). */
export function buildLedgerFieldsFromParty(party, partyType) {
  const text = (value) => String(value ?? '').trim();
  const branchId = party.branchId?._id || party.branchId;
  return {
    branch: branchId && mongoose.Types.ObjectId.isValid(branchId) ? branchId : null,
    ...(isCreditLimitAwaitingApproval(party) ? {} : { creditLimit: Math.max(0, Number(party.creditLimit) || 0) }),
    defaultCreditPeriod: Math.max(0, parseInt(party.creditPeriod, 10) || 0),
    paymentTerms: text(party.paymentTerms),
    mailingDetails: {
      name: cleanName(partyType === 'Customer' ? party.customerName : party.vendorName),
      contactPerson: text(party.contactPerson),
      mobile: text(party.mobile),
      phone: text(party.mobile),
      alternateNumber: text(party.alternateMobile),
      email: text(party.email).toLowerCase(),
      website: text(party.website),
      address: text(party.address),
      addressLine2: text(party.addressLine2),
      country: text(party.country) || 'India',
      state: text(party.state),
      city: text(party.city),
      pincode: text(party.pinCode),
    },
    taxDetails: {
      legalName: text(party.legalName),
      panNumber: text(party.pan).toUpperCase(),
      gstin: text(party.gstin).toUpperCase(),
      gstRegistrationType: toLedgerGstType(party.gstRegistrationType),
      ...(partyType === 'Vendor'
        ? { isTdsApplicable: Boolean(party.tdsApplicable), tdsSection: text(party.tdsSection) }
        : {}),
    },
    bankingDetails: {
      bankName: text(party.bankName),
      accountHolderName: text(party.accountHolderName),
      accountNumber: text(party.accountNumber),
      ifscCode: text(party.ifscCode).toUpperCase(),
      branchName: text(party.bankBranch),
    },
  };
}

/**
 * Reverse-sync updates made from Customer Master or Vendor Master back to its linked Ledger
 * without triggering a sync loop. A link to a ledger that is not a customer/vendor account
 * (for example Purchase A/c) is left alone, so a party can never rename or close it.
 */
export async function syncPartyToLinkedLedger(
  companyId,
  party,
  partyType,
  { syncOpening = false, session = null } = {}
) {
  if (!companyId || !party?.linkedLedgerId) return null;

  const ledgerId = typeof party.linkedLedgerId === 'object' ? party.linkedLedgerId._id : party.linkedLedgerId;
  if (!ledgerId || !mongoose.Types.ObjectId.isValid(ledgerId)) return null;

  const ledger = await Ledger.findOne({ _id: ledgerId, company: companyId }, null, session ? { session } : undefined);
  if (!(await isLedgerOfPartyType(companyId, ledger, partyType))) return null;

  const partyName = partyType === 'Customer' ? party.customerName : party.vendorName;
  const partyCode = partyType === 'Customer' ? party.customerCode : party.vendorCode;
  const names = [partyLedgerName(partyName), ...(partyCode ? [partyLedgerName(partyName, partyCode)] : [])];
  if (cleanName(partyName) && !names.map(nameKey).includes(nameKey(ledger.name))) {
    // A name already used by another account gets the party code added
    for (const name of names) {
      const taken = await Ledger.findOne({
        company: companyId,
        _id: { $ne: ledger._id },
        name: { $regex: new RegExp(`^${escapeRegex(name)}$`, 'i') },
      }).select('_id').lean();
      if (!taken) {
        ledger.name = name;
        break;
      }
    }
  } else if (cleanName(partyName) && nameKey(ledger.name) === nameKey(names[0])) {
    ledger.name = names[0]; // same name, only capital letters or spaces changed
  }

  const fields = buildLedgerFieldsFromParty(party, partyType);
  if (typeof party.branchId !== 'undefined') ledger.branch = fields.branch;

  // The ledger holds the opening balance of the books; other edits must not overwrite it
  if (syncOpening && typeof party.openingBalance !== 'undefined') {
    ledger.openingBalance = Math.max(0, Number(party.openingBalance) || 0);
  }
  if (syncOpening && ['Dr', 'Cr'].includes(party.openingBalanceType)) {
    ledger.openingBalanceType = party.openingBalanceType;
  }
  if (typeof party.creditLimit !== 'undefined' && fields.creditLimit !== undefined) {
    ledger.creditLimit = fields.creditLimit;
  }
  if (typeof party.creditPeriod !== 'undefined') ledger.defaultCreditPeriod = fields.defaultCreditPeriod;
  if (typeof party.paymentTerms !== 'undefined') ledger.paymentTerms = fields.paymentTerms;

  for (const section of ['mailingDetails', 'taxDetails', 'bankingDetails']) {
    ledger[section] = { ...(ledger[section]?.toObject?.() || ledger[section] || {}), ...fields[section] };
  }

  if (party.status) ledger.isActive = party.status !== 'Inactive';

  await ledger.save(session ? { session } : undefined);
  return ledger;
}

/**
 * Safely reconcile all existing Customer- and Vendor-classified Accounts Master ledgers
 * with Customer Master and Vendor Master without overwriting or deleting existing records.
 *
 * Behaviour for each existing Customer/Vendor Ledger:
 * 1. If a Customer/Vendor is already linked via linkedLedgerId -> leave intact (alreadyLinked).
 * 2. Else if an unlinked Customer/Vendor in the same company matches by GSTIN or exact name ->
 *    establish linkedLedgerId and backfill missing details while preserving existing party data.
 * 3. Else if no duplicate/conflicting GSTIN link exists -> create the missing Customer/Vendor
 *    record linked to ledger._id with sequential party code allocation.
 * An inactive ledger without a party is left alone: its party was deleted on purpose.
 */
export async function reconcileExistingPartyAccounts(companyId = null, options = {}) {
  const { dryRun = false, userId = null } = options;

  const ledgerFilter = { accountType: { $in: ['Customer', 'Vendor'] } };
  if (companyId) {
    ledgerFilter.company = companyId;
  }

  const ledgers = await Ledger.find(ledgerFilter).lean();
  ledgers.sort((a, b) => {
    const compCmp = String(a.company).localeCompare(String(b.company));
    if (compCmp !== 0) return compCmp;
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (tA !== tB) return tA - tB;
    return String(a._id).localeCompare(String(b._id));
  });

  const summary = {
    totalInspected: ledgers.length,
    customersInspected: 0,
    vendorsInspected: 0,
    alreadyLinked: 0,
    skippedInactive: 0,
    linkedExistingCustomers: 0,
    linkedExistingVendors: 0,
    createdCustomers: 0,
    createdVendors: 0,
    skippedConflicts: [],
    errors: [],
    dryRun: Boolean(dryRun),
  };

  for (const ledger of ledgers) {
    const config = getPartyModelConfig(ledger.accountType);
    if (!config) continue;

    if (ledger.accountType === 'Customer') summary.customersInspected++;
    else summary.vendorsInspected++;

    const { Model, nameField, codeField, label } = config;
    const cid = ledger.company;

    try {
      // 1. Check authoritative link
      const existingLinked = await Model.findOne({ companyId: cid, linkedLedgerId: ledger._id }).lean();
      if (existingLinked) {
        summary.alreadyLinked++;
        continue;
      }
      if (ledger.isActive === false) {
        summary.skippedInactive++;
        continue;
      }

      const mapped = buildPartyFieldsFromLedger(ledger, ledger.accountType);

      // 2. Prevent conflicting GSTIN hijack against another already-linked ledger
      if (mapped.gstin) {
        const gstinOwner = await Model.findOne({ companyId: cid, gstin: mapped.gstin }).lean();
        if (gstinOwner && gstinOwner.linkedLedgerId && String(gstinOwner.linkedLedgerId) !== String(ledger._id)) {
          const otherLedger = await Ledger.findOne({ _id: gstinOwner.linkedLedgerId, company: cid })
            .select('_id name')
            .lean();
          if (otherLedger) {
            summary.skippedConflicts.push({
              ledgerId: String(ledger._id),
              ledgerName: ledger.name,
              accountType: ledger.accountType,
              reason: `GSTIN "${mapped.gstin}" is already linked to ${label} "${gstinOwner[nameField]}" (${gstinOwner[codeField]}).`,
            });
            continue;
          }
        }
      }

      // 3. Look for a matching party without its own ledger, by GSTIN or case-insensitive exact name
      const unlinkedMatch = await findPartyWithoutLedger(cid, ledger.accountType, mapped);
      if (unlinkedMatch?.linkedLedgerId) {
        // Moving an existing link is left to the party-ledger reconciliation, which reports first
        summary.skippedConflicts.push({
          ledgerId: String(ledger._id),
          ledgerName: ledger.name,
          accountType: ledger.accountType,
          reason: `The ${label} "${unlinkedMatch[nameField]}" (${unlinkedMatch[codeField]}) is linked to a ledger that is not a ${label} account.`,
        });
        continue;
      }

      if (unlinkedMatch) {
        if (!dryRun) {
          const updateData = buildUpdatePayloadForExistingParty(unlinkedMatch, mapped, { wasUnlinked: true });
          updateData.updatedBy = userId || unlinkedMatch.updatedBy || null;
          await Model.updateOne(
            { _id: unlinkedMatch._id, companyId: cid },
            { $set: updateData },
            { runValidators: true }
          );
        }
        if (ledger.accountType === 'Customer') summary.linkedExistingCustomers++;
        else summary.linkedExistingVendors++;
        continue;
      }

      // 4. Create missing linked party record
      if (!dryRun) {
        await syncSinglePartyTarget(ledger, ledger.accountType, { userId });
      }
      if (ledger.accountType === 'Customer') summary.createdCustomers++;
      else summary.createdVendors++;
    } catch (err) {
      summary.errors.push({
        ledgerId: String(ledger._id),
        ledgerName: ledger.name,
        accountType: ledger.accountType,
        message: err.message,
      });
    }
  }

  return summary;
}

import mongoose from 'mongoose';
import AccountingGroup from '../models/AccountingGroup.js';
import AuditLog from '../models/AuditLog.js';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import Vendor from '../models/Vendor.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { runAtomicTransaction } from './invoiceBillingHelper.js';
import {
  allocateNextLedgerCode,
  assertPartyNotInBooks,
  isLedgerOfPartyType,
  withLedgerMasterLock,
} from './ledgerService.js';
import {
  buildLedgerFieldsFromParty,
  isDifferentBusiness,
  partyLedgerName,
  syncPartyToLinkedLedger,
} from './partySyncService.js';
import { nameKey, nameMatcher } from '../utils/textInput.js';

/**
 * Keeps every supplier and buyer tied to one ledger in the Chart of Accounts.
 * The party stores the ledger id in `linkedLedgerId`; the ledger sits under Sundry Creditors
 * (suppliers) or Sundry Debtors (buyers).
 */
const PARTY = {
  Vendor: {
    Model: Vendor,
    nameField: 'vendorName',
    codeField: 'vendorCode',
    groupName: 'Sundry Creditors',
    balanceType: 'Cr',
    label: 'supplier',
  },
  Customer: {
    Model: Customer,
    nameField: 'customerName',
    codeField: 'customerCode',
    groupName: 'Sundry Debtors',
    balanceType: 'Dr',
    label: 'buyer',
  },
};

function fail(message, code, statusCode = 409, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

const idOf = (ref) => (ref ? String(ref._id || ref) : '');
const plain = (doc) => (typeof doc?.toObject === 'function' ? doc.toObject() : doc);

/** A supplier master record that is only a buyer has no creditor account. */
const needsNoLedger = (partyType, party) => partyType === 'Vendor' && party.partyRole === 'Customer';

function findOtherOwner(companyId, partyType, ledgerId, partyId) {
  const { Model } = PARTY[partyType];
  return Model.findOne({ companyId, linkedLedgerId: ledgerId, ...(partyId ? { _id: { $ne: partyId } } : {}) }).lean();
}

/** Same name and nothing (PAN, GSTIN, mobile) that shows it is somebody else. */
function looksLikeSameParty(a, b) {
  if (isDifferentBusiness(a, b)) return false;
  return !(a.mobile && b.mobile && String(a.mobile).trim() !== String(b.mobile).trim());
}

async function findSameParty(companyId, partyType, party) {
  const { Model, nameField } = PARTY[partyType];
  const others = await Model.find({
    companyId,
    [nameField]: { $regex: nameMatcher(party[nameField]) },
    ...(party._id ? { _id: { $ne: party._id } } : {}),
  }).lean();
  return others.filter((other) => looksLikeSameParty(party, other));
}

async function findPartyGroup(companyId, groupName, { seed = true } = {}) {
  const find = () => AccountingGroup.findOne({ company: companyId, name: { $regex: nameMatcher(groupName) } }).lean();
  let group = await find();
  if (!group && seed) {
    await seedCompanyPredefinedGroups(companyId);
    group = await find();
  }
  if (group?.status === 'inactive') {
    throw fail(`The accounting group "${group.name}" is inactive. Activate it before adding parties.`, 'GROUP_INACTIVE', 400);
  }
  if (!group && seed) throw fail(`The accounting group "${groupName}" is missing in this company.`, 'GROUP_NOT_FOUND', 400);
  return group;
}

/**
 * Decides which ledger belongs to a party. Changes nothing.
 * action: keep | link | create | none | review (review = a person has to decide; see `reason`).
 * `careful` (used by the reconciliation) sends every doubtful case to review.
 * `ctx` carries what a dry run has already planned: used ledger ids and new ledger names.
 */
async function planPartyLedger(companyId, partyType, party, { requestedLedgerId, careful = false, ctx = null } = {}) {
  const { nameField, codeField, groupName, label } = PARTY[partyType];
  const current = party.linkedLedgerId
    ? await Ledger.findOne({ _id: idOf(party.linkedLedgerId), company: companyId }).lean()
    : null;

  if (needsNoLedger(partyType, party)) {
    const chosen = requestedLedgerId
      ? await Ledger.findOne({ _id: requestedLedgerId, company: companyId }).lean()
      : current;
    return { action: careful ? 'review' : 'none', ledger: chosen, reason: 'Supplier record has the party role "Customer".' };
  }

  if (await isLedgerOfPartyType(companyId, current, partyType)) {
    if (requestedLedgerId && String(requestedLedgerId) !== String(current._id)) {
      throw fail(
        `This ${label} already has the ledger "${current.name}". Its entries are kept there, so the ledger cannot be changed.`,
        'PARTY_LEDGER_LOCKED'
      );
    }
    const shared = await findOtherOwner(companyId, partyType, current._id, party._id);
    return { action: 'keep', ledger: current, shared: Boolean(shared), sharedWith: shared };
  }

  if (requestedLedgerId) {
    const ledger = await Ledger.findOne({ _id: requestedLedgerId, company: companyId }).lean();
    if (!(await isLedgerOfPartyType(companyId, ledger, partyType))) {
      throw fail(`Select a ledger under "${groupName}" for this ${label}.`, 'INVALID_PARTY_LEDGER', 400, {
        fieldErrors: { linkedLedgerId: `Select a ledger under "${groupName}".` },
      });
    }
    const owner = await findOtherOwner(companyId, partyType, ledger._id, party._id);
    if (owner) {
      throw fail(
        `The ledger "${ledger.name}" is already linked to ${owner[nameField]} (${owner[codeField]}).`,
        'LEDGER_ALREADY_LINKED'
      );
    }
    return { action: 'link', ledger, replaced: current, matchedBy: 'selection' };
  }

  // The party's own account, kept on purpose under another group (for example Current Liabilities)
  if (current && !current.isSystem && nameKey(current.name) === nameKey(partyLedgerName(party[nameField]))) {
    return {
      action: careful ? 'review' : 'none',
      ledger: current,
      reason: `Linked to its own ledger "${current.name}", but that ledger is not under "${groupName}". Move the ledger to that group.`,
    };
  }

  if (party.status === 'Inactive') return { action: 'none', ledger: null, replaced: current, inactive: true };

  const isFree = async (ledger) =>
    !ctx?.usedLedgers.has(String(ledger._id)) &&
    !(await findOtherOwner(companyId, partyType, ledger._id, party._id));
  const keepUsable = async (ledgers) => {
    const usable = [];
    for (const ledger of ledgers) {
      if ((await isLedgerOfPartyType(companyId, ledger, partyType)) && (await isFree(ledger))) usable.push(ledger);
    }
    return usable;
  };

  const plainName = partyLedgerName(party[nameField]);
  const [withGstin, withName] = await Promise.all([
    party.gstin ? Ledger.find({ company: companyId, 'taxDetails.gstin': party.gstin }).lean() : [],
    Ledger.findOne({ company: companyId, name: { $regex: nameMatcher(plainName) } }).lean(),
  ]);
  const byGstin = await keepUsable(withGstin);
  const byName = (await keepUsable(withName ? [withName] : []))[0] || null;
  const nameLedgerIsOther = byName
    ? isDifferentBusiness(party, { pan: byName.taxDetails?.panNumber, gstin: byName.taxDetails?.gstin })
    : false;

  if (byGstin.length > 1) {
    return { action: 'review', replaced: current, reason: `${byGstin.length} unlinked ledgers carry the GSTIN of this ${label}: ${byGstin.map((l) => l.name).join(', ')}.` };
  }
  if (byGstin.length && byName && !nameLedgerIsOther && String(byGstin[0]._id) !== String(byName._id)) {
    return { action: 'review', replaced: current, reason: `The ledger "${byGstin[0].name}" has the same GSTIN and the ledger "${byName.name}" has the same name.` };
  }

  const sameParties = await findSameParty(companyId, partyType, party);
  const match = byGstin[0] || (nameLedgerIsOther ? null : byName);
  if (careful) {
    const twin = sameParties[0];
    if (twin) {
      return { action: 'review', reason: `Another ${label} record has the same name: ${twin[nameField]} (${twin[codeField]}). Keep one and remove or rename the other.` };
    }
    if (nameLedgerIsOther) {
      return { action: 'review', reason: `The ledger "${byName.name}" has the same name but another PAN or GSTIN.` };
    }
    if (match && match.isActive === false) {
      return { action: 'review', reason: `The matching ledger "${match.name}" is inactive.` };
    }
  }
  if (match) return { action: 'link', ledger: match, replaced: current, matchedBy: byGstin[0] ? 'GSTIN' : 'name' };

  // No ledger to reuse
  let name = plainName;
  if (withName || ctx?.newNames.has(nameKey(plainName))) {
    const isPartyLedger =
      !withName ||
      (await isLedgerOfPartyType(companyId, withName, 'Vendor')) ||
      (await isLedgerOfPartyType(companyId, withName, 'Customer'));
    if (careful && !isPartyLedger) {
      return { action: 'review', reason: `The name is already used by the ledger "${withName.name}", which is not a ${label} account.` };
    }
    name = partyLedgerName(party[nameField], party[codeField]);
    if (await Ledger.exists({ company: companyId, name: { $regex: nameMatcher(name) } })) {
      return { action: 'review', replaced: current, reason: `The ledger names "${plainName}" and "${name}" are both in use.` };
    }
  }
  return { action: 'create', ledger: null, replaced: current, name };
}

/** Fills only the empty fields of a ledger that existed before the party was linked to it. */
async function fillEmptyLedgerFields(ledgerId, companyId, party, partyType, { session, activate }) {
  const ledger = await Ledger.findOne({ _id: ledgerId, company: companyId }, null, session ? { session } : undefined);
  const fields = buildLedgerFieldsFromParty(party, partyType);
  if (!ledger.branch) ledger.branch = fields.branch;
  for (const key of ['creditLimit', 'defaultCreditPeriod', 'paymentTerms']) {
    if (!ledger[key] && fields[key]) ledger[key] = fields[key];
  }
  if (!ledger.taxDetails.gstin && fields.taxDetails.gstin) {
    ledger.taxDetails.gstRegistrationType = fields.taxDetails.gstRegistrationType;
  }
  for (const section of ['mailingDetails', 'taxDetails', 'bankingDetails']) {
    for (const [key, value] of Object.entries(fields[section])) {
      if (!ledger[section][key] && value) ledger[section][key] = value;
    }
  }
  if (!ledger.code) ledger.code = await allocateNextLedgerCode(companyId, partyType);
  if (activate) ledger.isActive = true;
  await ledger.save(session ? { session } : undefined);
  return ledger;
}

async function writeAudit(companyId, partyType, party, plan, ledger, userId) {
  if (plan.action !== 'create' && plan.action !== 'link') return;
  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: plan.action === 'create' ? 'PARTY_LEDGER_CREATED' : 'PARTY_LEDGER_LINKED',
      targetType: 'LEDGER',
      targetId: ledger._id,
      targetName: ledger.name,
      details: {
        partyType,
        partyId: String(party._id),
        partyCode: party[PARTY[partyType].codeField],
        matchedBy: plan.matchedBy || null,
        previousLedgerId: plan.replaced ? String(plan.replaced._id) : null,
      },
    });
  } catch (err) {
    console.warn('[Party Ledger] Audit entry was not saved:', err.message);
  }
}

/**
 * Saves a supplier or buyer together with its ledger: both are stored, or neither.
 *
 * `party`  the record as it will look after saving (with its code)
 * `save`   ({ session, link }) => saved document; `link` holds the fields to store with it
 * `requestedLedgerId`  ledger picked by the user, if any
 * `syncOpening`        the opening balance was typed by a user who may change ledgers
 */
export async function savePartyWithLedger(
  companyId,
  partyType,
  { party, save, requestedLedgerId = null, syncOpening = false, isNew = false, careful = false, plan: givenPlan, userId = null }
) {
  const { groupName, balanceType, label, nameField, codeField } = PARTY[partyType];

  return withLedgerMasterLock(companyId, async () => {
    if (isNew && !needsNoLedger(partyType, party)) {
      const [twin] = await findSameParty(companyId, partyType, party);
      if (twin) {
        throw fail(
          `A ${label} named "${twin[nameField]}" (${twin[codeField]}) already exists in this company. Use that record, or enter a PAN, GSTIN or mobile number that tells them apart.`,
          'DUPLICATE_PARTY',
          409,
          { fieldErrors: { [nameField]: `This ${label} already exists (${twin[codeField]}).` } }
        );
      }
    }

    const plan = givenPlan || (await planPartyLedger(companyId, partyType, party, { requestedLedgerId, careful }));
    if (plan.action === 'review' && isNew) {
      throw fail(`${plan.reason} Choose the right one in "Linked Accounting Ledger".`, 'PARTY_LEDGER_AMBIGUOUS');
    }

    let newLedger = null;
    if (plan.action === 'create') {
      const group = await findPartyGroup(companyId, groupName);
      newLedger = {
        ...buildLedgerFieldsFromParty(party, partyType),
        company: companyId,
        name: plan.name,
        code: await allocateNextLedgerCode(companyId, partyType),
        accountType: partyType,
        group: group._id,
        openingBalance: Math.max(0, Number(party.openingBalance) || 0),
        openingBalanceType: ['Dr', 'Cr'].includes(party.openingBalanceType) ? party.openingBalanceType : balanceType,
        maintainBalancesBillByBill: true,
        isActive: true,
      };
    }

    const { saved, ledger } = await runAtomicTransaction(async (session) => {
      const options = session ? { session } : undefined;
      let created = null;
      try {
        if (newLedger) created = await new Ledger(newLedger).save(options);
        const target = created || plan.ledger || null;
        const link = { linkedLedgerId: target?._id || null };

        // Keep the earlier general ledger as a profile mapping, so nothing the user chose is lost
        const mapped = (party.mappedLedgerIds || []).map(idOf);
        if (plan.replaced && !mapped.includes(String(plan.replaced._id))) {
          link.mappedLedgerIds = [...mapped, String(plan.replaced._id)];
        }
        // An existing ledger's own opening balance is the one in the books
        const ledgerOpening = plan.action === 'link' ? Number(plan.ledger.openingBalance) || 0 : 0;
        if (ledgerOpening > 0 && (syncOpening || !Number(party.openingBalance))) {
          link.openingBalance = ledgerOpening;
          link.openingBalanceType = plan.ledger.openingBalanceType;
        }

        const savedDoc = await save({ session, link });
        const savedParty = plain(savedDoc);

        if (plan.action === 'link') {
          const linked = await fillEmptyLedgerFields(plan.ledger._id, companyId, savedParty, partyType, {
            session,
            activate: savedParty.status !== 'Inactive',
          });
          if (syncOpening && !ledgerOpening && Number(savedParty.openingBalance) > 0) {
            linked.openingBalance = Number(savedParty.openingBalance);
            linked.openingBalanceType = savedParty.openingBalanceType || balanceType;
            await linked.save(options);
          }
        } else if (plan.action === 'keep' && !plan.shared) {
          await syncPartyToLinkedLedger(companyId, savedParty, partyType, { syncOpening, session });
        }
        return { saved: savedDoc, ledger: target };
      } catch (err) {
        // Without transactions the new ledger must be taken back by hand
        if (!session && created) await Ledger.deleteOne({ _id: created._id, company: companyId });
        throw err;
      }
    });

    await writeAudit(companyId, partyType, plain(saved), plan, ledger, userId);
    return { saved, ledger, plan };
  });
}

/** Saves the changes made on a loaded supplier/buyer document together with its ledger. */
export function savePartyDocument(companyId, partyType, doc, options = {}) {
  const party = doc.toObject();
  const changes = {};
  for (const path of doc.modifiedPaths()) {
    if (!path.includes('.')) changes[path] = party[path];
  }
  return savePartyWithLedger(companyId, partyType, {
    ...options,
    party,
    // Loaded again on every try, because a repeated transaction must write the same changes again
    save: async ({ session, link }) => {
      const fresh = await PARTY[partyType].Model.findOne({ _id: doc._id, companyId }, null, session ? { session } : undefined);
      fresh.set({ ...changes, ...link });
      return fresh.save(session ? { session } : undefined);
    },
  });
}

/** An opening balance typed on a party goes into the books with its ledger, so it needs the ledger right. */
export function assertMayEnterOpening(data, canEditOpeningBalance) {
  if (Number(data.openingBalance) > 0 && !canEditOpeningBalance) {
    throw fail('You need permission to edit ledgers to enter an opening balance.', 'FORBIDDEN', 403);
  }
}

/**
 * Deletes a party that has no entries. Its ledger is never deleted: it is only marked inactive,
 * and used again if the same party is added later.
 */
export async function deletePartyKeepLedger(companyId, partyType, party, partyLabel) {
  const { Model } = PARTY[partyType];
  return withLedgerMasterLock(companyId, async () => {
    const ledger = party.linkedLedgerId
      ? await Ledger.findOne({ _id: idOf(party.linkedLedgerId), company: companyId }).lean()
      : null;
    const isOwn = await isLedgerOfPartyType(companyId, ledger, partyType);
    const isSameName =
      !isOwn && ledger && !ledger.isSystem && nameKey(ledger.name) === nameKey(partyLedgerName(party[PARTY[partyType].nameField]));
    const shared = isOwn && (await findOtherOwner(companyId, partyType, ledger._id, party._id));
    // The entries of a shared ledger stay with the other record, so a duplicate can be removed
    if ((isOwn && !shared) || isSameName) await assertPartyNotInBooks(companyId, ledger, partyLabel);

    const closeLedger = Boolean(isOwn && !shared && ledger.isActive !== false);
    await runAtomicTransaction(async (session) => {
      const options = session ? { session } : undefined;
      await Model.deleteOne({ _id: party._id, companyId }, options);
      if (closeLedger) await Ledger.updateOne({ _id: ledger._id, company: companyId }, { $set: { isActive: false } }, options);
    });
    return closeLedger ? ` Its ledger "${ledger.name}" is kept in the Chart of Accounts as inactive.` : '';
  });
}

/** Active ledgers of the right group that no supplier/buyer uses yet, for the "Linked Accounting Ledger" list. */
export async function listFreePartyLedgers(companyId, partyType) {
  const { Model, groupName } = PARTY[partyType];
  const [used, groups] = await Promise.all([
    Model.distinct('linkedLedgerId', { companyId, linkedLedgerId: { $ne: null } }),
    AccountingGroup.find({ company: companyId }).select('name parent').lean(),
  ]);

  const groupIds = groups.filter((g) => nameKey(g.name) === nameKey(groupName)).map((g) => String(g._id));
  for (let added = true; added; ) {
    const children = groups.filter((g) => groupIds.includes(idOf(g.parent)) && !groupIds.includes(String(g._id)));
    children.forEach((g) => groupIds.push(String(g._id)));
    added = children.length > 0;
  }

  return Ledger.find({
    company: companyId,
    isActive: { $ne: false },
    isSystem: { $ne: true },
    _id: { $nin: used },
    $or: [{ accountType: partyType }, { accountType: 'General Ledger', group: { $in: groupIds } }],
  })
    .select('_id name code')
    .sort({ name: 1 })
    .lean();
}

/**
 * Finds suppliers and buyers saved before ledgers were created automatically and gives each one
 * its ledger. Report only unless `dryRun` is false. Doubtful cases are listed under `review`
 * and never changed. Running it again changes nothing more.
 */
export async function reconcilePartyLedgers(companyId, { dryRun = true, userId = null, partyTypes = ['Vendor', 'Customer'] } = {}) {
  const report = {
    companyId: String(companyId),
    dryRun: Boolean(dryRun),
    checked: 0,
    alreadyLinked: 0,
    linked: [],
    created: [],
    skippedInactive: [],
    review: [],
    errors: [],
    openingBalancesAdded: { Dr: 0, Cr: 0 },
  };

  await withLedgerMasterLock(companyId, async () => {
    // Names are unique across the whole company; a ledger can serve one supplier and one buyer
    const newNames = new Set();
    for (const partyType of partyTypes) {
      const { Model, nameField, codeField, groupName, balanceType } = PARTY[partyType];
      const ctx = { usedLedgers: new Set(), newNames };
      if (!(await findPartyGroup(companyId, groupName, { seed: false }))) {
        report.errors.push({ partyType, message: `The accounting group "${groupName}" is missing; it is added when changes are applied.` });
      }

      const parties = await Model.find({ companyId }).sort({ createdAt: 1, _id: 1 }).lean();
      for (const party of parties) {
        report.checked++;
        const row = { partyType, partyId: String(party._id), code: party[codeField], name: party[nameField] };
        try {
          const plan = await planPartyLedger(companyId, partyType, party, { careful: true, ctx });
          const ledgerInfo = plan.ledger
            ? { ledgerId: String(plan.ledger._id), ledgerName: plan.ledger.name, ledgerCode: plan.ledger.code || '' }
            : {};

          if (plan.action === 'keep') {
            if (plan.shared) {
              const other = plan.sharedWith;
              report.review.push({ ...row, ...ledgerInfo, reason: `The ledger "${plan.ledger.name}" is also linked to ${other[nameField]} (${other[codeField]}).` });
            } else {
              report.alreadyLinked++;
            }
            continue;
          }
          if (plan.action === 'review') {
            report.review.push({ ...row, ...ledgerInfo, reason: plan.reason });
            continue;
          }
          if (plan.action === 'none') {
            report.skippedInactive.push({ ...row, reason: 'Party is inactive; a ledger is added when it is made active again.' });
            continue;
          }

          const partyOpening = Number(party.openingBalance) || 0;
          const partyOpeningType = party.openingBalanceType || balanceType;
          const result = { ...row, ...ledgerInfo };
          if (plan.replaced) result.replacedLink = plan.replaced.name;
          if (plan.action === 'create') {
            Object.assign(result, { ledgerName: plan.name, group: groupName, openingBalance: partyOpening, openingBalanceType: partyOpeningType });
          } else {
            const ledgerOpening = Number(plan.ledger.openingBalance) || 0;
            result.matchedBy = plan.matchedBy;
            if (partyOpening && (partyOpening !== ledgerOpening || partyOpeningType !== plan.ledger.openingBalanceType)) {
              result.openingDiffers = `Party ${partyOpening} ${partyOpeningType}, ledger ${ledgerOpening} ${plan.ledger.openingBalanceType}. The ledger was not changed.`;
            }
          }

          if (!dryRun) {
            const { ledger } = await savePartyWithLedger(companyId, partyType, {
              party,
              plan,
              userId,
              save: async ({ session, link }) => {
                await Model.updateOne({ _id: party._id, companyId }, { $set: link }, session ? { session } : undefined);
                return { ...party, ...link };
              },
            });
            Object.assign(result, { ledgerId: String(ledger._id), ledgerCode: ledger.code });
          }

          if (plan.action === 'create') {
            newNames.add(nameKey(plan.name));
            report.created.push(result);
            report.openingBalancesAdded[partyOpeningType] += partyOpening;
          } else {
            ctx.usedLedgers.add(String(plan.ledger._id));
            report.linked.push(result);
          }
        } catch (err) {
          report.errors.push({ ...row, message: err.message });
        }
      }
    }
  });

  return report;
}

/**
 * Ledger picked in a Supplier/Buyer Profile. Older screens sent the first "General Ledger" mapping
 * (such as Purchase A/c) in this field, so a value that is only a mapping is not a choice.
 */
export async function resolveProfileLedgerChoice(companyId, partyType, linkedLedgerId, { mappedLedgerIds, existing = null }) {
  const requested = readRequestedLedgerId(linkedLedgerId);
  if (!requested) return null;
  if (!mappedLedgerIds.includes(requested)) return requested;
  if (existing?.linkedLedgerId) return null;
  const ledger = await Ledger.findOne({ _id: requested, company: companyId }).lean();
  if (!(await isLedgerOfPartyType(companyId, ledger, partyType))) return null;
  return (await findOtherOwner(companyId, partyType, ledger._id, null)) ? null : requested;
}

/** Ids from the browser may be blank or damaged; only a real id counts as a choice. */
export function readRequestedLedgerId(value) {
  const id = idOf(value);
  return id && mongoose.Types.ObjectId.isValid(id) ? id : null;
}

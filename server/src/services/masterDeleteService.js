import mongoose from 'mongoose';
import Fpo from '../models/Fpo.js';
import { VillageMaster } from '../models/VillageMaster.js';
import Village from '../models/Village.js';
import ServiceProviderProfile from '../models/ServiceProviderProfile.js';
import SundryDebtorProfile from '../models/SundryDebtorProfile.js';
import SundryCreditorProfile from '../models/SundryCreditorProfile.js';
import AuditLog from '../models/AuditLog.js';
import { removeStoredFpoLogo } from './fpoLogoStorageService.js';

export class MasterDeleteError extends Error {
  constructor(message, code, statusCode, details = null) {
    super(message);
    this.name = 'MasterDeleteError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * ignore: models that only keep the history of a village mapping; they never block a delete.
 * codeLinks: models that may hold the record's code without its id.
 */
const MASTERS = {
  villageMaster: {
    model: VillageMaster, label: 'Village', code: 'villageCode', name: 'villageName', company: 'companyId', action: 'VILLAGE_DELETED',
  },
  villageMapping: {
    model: Village, label: 'Village', code: 'village_code', name: 'village_name', company: 'company_id', action: 'VILLAGE_DELETED',
    ignore: ['VillageMappingHistory'],
  },
  fpo: {
    model: Fpo, label: 'FPO', code: 'fpoCode', name: 'fpoName', company: 'company', action: 'FPO_DELETED',
    ignore: ['VillageMappingHistory'],
    codeLinks: { Branch: 'fpoCode' },
    afterDelete: (doc) => doc.logo?.storageKey && removeStoredFpoLogo(doc.logo.storageKey),
  },
  serviceProvider: {
    model: ServiceProviderProfile, label: 'Service Provider', code: 'accountCode', name: 'accountName', company: 'companyId', action: 'SERVICE_PROVIDER_DELETED',
  },
  sundryDebtor: {
    model: SundryDebtorProfile, label: 'Sundry Debtor', code: 'accountCode', name: 'accountName', company: 'companyId', action: 'SUNDRY_DEBTOR_DELETED',
  },
  sundryCreditor: {
    model: SundryCreditorProfile, label: 'Sundry Creditor', code: 'accountCode', name: 'accountName', company: 'companyId', action: 'SUNDRY_CREDITOR_DELETED',
  },
};

const MODEL_LABELS = {
  Customer: 'Buyer Profile',
  FpoBranchMapping: 'FPO Branch Mapping',
  HatcheryDocDispatch: 'Hatchery Dispatch',
  ServiceProviderProfile: 'Service Provider Profile',
  Village: 'Village Mapping',
  VillageMaster: 'Village Master',
  Warehouse: 'Godown',
};
const modelLabel = (name) => MODEL_LABELS[name] || name.replace(/([a-z])([A-Z])/g, '$1 $2');

function pathsReferringTo(schema, modelName, prefix = '') {
  const paths = [];
  schema.eachPath((path, type) => {
    if ((type.options?.ref || type.caster?.options?.ref) === modelName) paths.push(prefix + path);
    if (type.schema) paths.push(...pathsReferringTo(type.schema, modelName, `${prefix}${path}.`));
  });
  return paths;
}

/** Where a record is used: every model whose schema refers to it, so modules added later are covered too. */
async function findUses(config, doc) {
  const target = config.model.modelName;
  const uses = await Promise.all(
    Object.values(mongoose.models)
      .filter((model) => !config.ignore?.includes(model.modelName))
      .map(async (model) => {
        const links = pathsReferringTo(model.schema, target).map((path) => ({ [path]: doc._id }));
        const codePath = config.codeLinks?.[model.modelName];
        if (codePath && doc[config.code]) links.push({ [codePath]: doc[config.code] });
        const count = links.length ? await model.countDocuments({ $or: links }) : 0;
        return { usedIn: modelLabel(model.modelName), count };
      })
  );
  return uses.filter((use) => use.count > 0).sort((a, b) => a.usedIn.localeCompare(b.usedIn));
}

/** Deletes a master record for good, but only when nothing else in the system uses it. */
export async function deleteMasterRecord(type, id, { companyId = null, isSuperAdmin = false, assignedCompanyIds = [], actorUserId = null, ipAddress = '' } = {}) {
  const config = MASTERS[type];
  if (!mongoose.Types.ObjectId.isValid(String(id))) {
    throw new MasterDeleteError(`Invalid ${config.label} ID.`, 'INVALID_ID', 400);
  }
  const doc = await config.model.findOne({ _id: id, ...(companyId ? { [config.company]: companyId } : {}) }).lean();
  if (!doc) throw new MasterDeleteError(`${config.label} record not found.`, 'NOT_FOUND', 404);

  const owner = doc[config.company] ? String(doc[config.company]) : '';
  if (owner && !isSuperAdmin && !assignedCompanyIds.includes(owner)) {
    throw new MasterDeleteError(`This ${config.label} belongs to another company and cannot be deleted from here.`, 'FORBIDDEN', 403);
  }

  const title = `${config.label} "${doc[config.name]}" (${doc[config.code]})`;
  const uses = await findUses(config, doc);
  if (uses.length) {
    throw new MasterDeleteError(
      `${title} cannot be deleted because it is used in: ${uses.map((u) => `${u.usedIn} (${u.count})`).join(', ')}. Remove it from there first, or mark it Inactive.`,
      'RECORD_IN_USE',
      409,
      { uses }
    );
  }

  const { deletedCount } = await config.model.deleteOne({ _id: doc._id });
  if (!deletedCount) throw new MasterDeleteError(`${config.label} record not found.`, 'NOT_FOUND', 404);

  await AuditLog.create({
    action: config.action,
    performedBy: actorUserId,
    company: owner || null,
    targetType: config.model.modelName,
    targetId: doc._id,
    targetName: doc[config.name],
    details: { code: doc[config.code], name: doc[config.name], status: doc.status },
    ipAddress,
  });
  await config.afterDelete?.(doc);

  return { id: String(doc._id), code: doc[config.code], name: doc[config.name], message: `${title} deleted successfully.` };
}

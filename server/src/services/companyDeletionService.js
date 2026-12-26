import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Group from '../models/Group.js';
import Role from '../models/Role.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import { withKeyedLock } from '../utils/keyedLock.js';

export class CompanyDeletionError extends Error {
  constructor(message, code, statusCode, details = null) {
    super(message);
    this.name = 'CompanyDeletionError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

// Bookkeeping about the company itself, or handled separately below.
const NOT_DEPENDENTS = new Set(['AuditLog', 'MasterSequence', 'SystemSettings', 'Group', 'User', 'Role']);

// GST ledgers added to every new company by seedCompanyGstLedgers (not marked isSystem there)
const SEEDED_GST_LEDGERS = [
  { code: 'IN-CGST', name: 'Input CGST' },
  { code: 'IN-SGST', name: 'Input SGST' },
  { code: 'IN-IGST', name: 'Input IGST' },
  { code: 'OUT-CGST', name: 'Output CGST' },
  { code: 'OUT-SGST', name: 'Output SGST' },
  { code: 'OUT-IGST', name: 'Output IGST' },
];

// The rows every company receives automatically when it is created do not block deletion.
const OWN_RECORDS_FILTER = {
  AccountingGroup: { isSystem: { $ne: true } },
  VoucherType: { isSystem: { $ne: true } },
  Ledger: { $or: [{ $nor: [{ isSystem: true }, ...SEEDED_GST_LEDGERS] }, { openingBalance: { $nin: [0, null] } }] },
};

const FINANCIAL_MODELS = new Set([
  'Voucher',
  'Transaction',
  'ReceivableInvoice',
  'VendorBill',
  'ManualBillAllocation',
  'BankReconciliation',
  'BankStatement',
  'BankStatementEntry',
  'InterestPosting',
  'InventoryVoucher',
  'StockMovement',
  'ServiceOrderRecord',
  'CreditLimitOverride',
]);

const companyAdminRoleFilter = (companyId) => ({
  company: companyId,
  isSystem: true,
  $or: [{ code: 'COMP_ADMIN' }, { key: { $regex: /_company_admin$/i } }],
});

const labelOf = (modelName) =>
  modelName.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^Tds /, 'TDS ').replace(/^Gst /, 'GST ').replace(/^Fpo/, 'FPO');

/**
 * Every registered model with a field that references Company counts as a dependent. A module
 * added later therefore blocks deletion on its own, without having to be listed here.
 */
function dependentModels() {
  const found = [];
  for (const modelName of mongoose.modelNames()) {
    if (NOT_DEPENDENTS.has(modelName)) continue;
    const model = mongoose.model(modelName);
    const paths = [];
    model.schema.eachPath((path, type) => {
      if (type.options?.ref === 'Company') paths.push(path);
    });
    if (paths.length > 0) found.push({ modelName, model, paths });
  }
  return found;
}

export async function getCompanyDependencies(company) {
  const id = company._id;
  const counts = await Promise.all(
    dependentModels().map(async ({ modelName, model, paths }) => {
      const conditions = [{ $or: paths.map((path) => ({ [path]: id })) }];
      if (OWN_RECORDS_FILTER[modelName]) conditions.push(OWN_RECORDS_FILTER[modelName]);
      return {
        key: modelName,
        label: labelOf(modelName),
        count: await model.countDocuments({ $and: conditions }),
        financial: FINANCIAL_MODELS.has(modelName),
      };
    })
  );

  // The company's own Company Admin and the user who created it do not block deletion
  const adminRoles = await Role.find(companyAdminRoleFilter(id)).select('_id').lean();
  const adminRoleIds = adminRoles.map((role) => role._id);
  const [customRoles, otherUsers] = await Promise.all([
    Role.countDocuments({ company: id, _id: { $nin: adminRoleIds } }),
    User.countDocuments({
      assignedCompanies: id,
      roles: { $nin: adminRoleIds },
      ...(company.createdBy ? { _id: { $ne: company.createdBy } } : {}),
    }),
  ]);
  counts.push({ key: 'User', label: 'User', count: otherUsers, financial: false });
  counts.push({ key: 'Role', label: 'Custom Role', count: customRoles, financial: false });

  return counts
    .filter((item) => item.count > 0)
    .sort((a, b) => Number(b.financial) - Number(a.financial) || b.count - a.count || a.label.localeCompare(b.label));
}

function blockedMessage(company, dependencies) {
  const shown = dependencies.slice(0, 6).map((item) => `${item.label} (${item.count})`);
  const rest = dependencies.length - shown.length;
  return (
    `Company "${company.name}" cannot be deleted because it has linked records: ` +
    `${shown.join(', ')}${rest > 0 ? ` and ${rest} more type(s)` : ''}. ` +
    (company.status === 'archived' ? 'It stays archived.' : 'Archive it instead.')
  );
}

export async function checkCompanyDeletion(companyId) {
  const company = mongoose.Types.ObjectId.isValid(companyId)
    ? await Company.findById(companyId).select('name status createdBy').lean()
    : null;
  if (!company) throw new CompanyDeletionError('Company not found.', 'NOT_FOUND', 404);

  const dependencies = await getCompanyDependencies(company);
  return {
    companyId: company._id,
    name: company.name,
    status: company.status,
    canDelete: dependencies.length === 0,
    dependencies,
    message: dependencies.length > 0 ? blockedMessage(company, dependencies) : '',
  };
}

const blockedError = (company, dependencies) =>
  new CompanyDeletionError(blockedMessage(company, dependencies), 'COMPANY_HAS_DEPENDENCIES', 409, { dependencies });

/**
 * Soft-deletes a company that has no dependent records. Nothing is removed from the database:
 * the company is hidden and closed, and its name, email, GSTIN and PAN become free to use again.
 */
export function softDeleteCompany({ companyId, actorId, ipAddress = '' }) {
  return withKeyedLock(`company-delete:${companyId}`, async () => {
    const check = await checkCompanyDeletion(companyId);
    if (!check.canDelete) throw blockedError(check, check.dependencies);

    const before = await Company.findById(companyId).lean();
    const identity = {
      normalizedName: before.normalizedName || '',
      email: before.email || '',
      gstin: before.gstin || '',
      pan: before.pan || '',
      group: before.group || null,
      status: before.status,
    };
    const marked = await Company.findOneAndUpdate(
      { _id: companyId, deletedAt: null },
      {
        $set: {
          status: 'archived',
          deletedAt: new Date(),
          deletedBy: actorId,
          updatedBy: actorId,
          deletedIdentity: identity,
          group: null,
        },
        $unset: { normalizedName: 1, email: 1, gstin: 1, pan: 1 },
      }
    );
    if (!marked) throw new CompanyDeletionError('Company not found.', 'NOT_FOUND', 404);

    const undo = () => {
      const { group, status, ...fields } = identity;
      const kept = Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
      return Company.updateOne(
        { _id: companyId },
        { $set: { ...kept, group, status, deletedAt: null, deletedBy: null, deletedIdentity: null } },
        { withDeleted: true }
      );
    };

    try {
      // Something may have been saved between the first check and closing the company
      const late = await getCompanyDependencies(before);
      if (late.length > 0) throw blockedError(before, late);

      const adminRoles = await Role.find(companyAdminRoleFilter(companyId)).select('_id').lean();
      const users = await User.find({ assignedCompanies: companyId }).select('_id assignedCompanies').lean();
      const inOtherCompanies = users.filter((user) => user.assignedCompanies.length > 1).map((user) => user._id);

      await AuditLog.create({
        action: 'COMPANY_DELETED',
        targetType: 'Company',
        targetId: before._id,
        targetName: before.name,
        company: before._id,
        performedBy: actorId,
        ipAddress,
        oldValues: identity,
        details: {
          softDelete: true,
          affectedUserIds: users.map((user) => user._id),
          unassignedUserIds: inOtherCompanies,
          deactivatedRoleIds: adminRoles.map((role) => role._id),
        },
      });

      await Role.updateMany(
        { _id: { $in: adminRoles.map((role) => role._id) } },
        { $set: { status: 'inactive', updatedBy: actorId } }
      );
      // Users who only had this company keep the link, so sign-in refuses them as "company inactive"
      await User.updateMany({ _id: { $in: users.map((user) => user._id) } }, { $inc: { tokenVersion: 1 } });
      await User.updateMany({ _id: { $in: inOtherCompanies } }, { $pull: { assignedCompanies: before._id } });
      if (before.group) await Group.updateOne({ _id: before.group }, { $pull: { members: before._id } });

      return { companyId: before._id, name: before.name, signedOutUsers: users.length };
    } catch (err) {
      const audited = await AuditLog.exists({ action: 'COMPANY_DELETED', targetId: before._id });
      if (!audited) await undo();
      throw err;
    }
  });
}

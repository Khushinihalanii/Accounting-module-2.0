import AccountingGroup from '../models/AccountingGroup.js';
import Company from '../models/Company.js';
import AuditLog from '../models/AuditLog.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import { getClientIp } from '../utils/tenantScope.js';
import {
  seedCompanyPredefinedGroups,
  buildGroupTree,
  isDescendantOrSelf,
  validateGroupDeletion,
  getNextAccountingGroupCode,
  allocateNextAccountingGroupCode,
  copySingleGroup,
  copyMultipleGroups,
  previewCopyMultipleGroups,
} from '../services/accountingGroupService.js';
import {
  MASTER_CODE_CONFIG,
  syncSequenceFloor,
  assertCodeImmutable,
} from '../services/codeGeneratorService.js';
import { resolveGroupClassification } from '../utils/accountingNature.js';
import { assertMainGroupNature, readMainGroup, readSubGroupCode } from '../utils/chartOfAccounts.js';
import { withKeyedLock } from '../utils/keyedLock.js';
import { cleanName, nameKey, nameMatcher, withTextFields } from '../utils/textInput.js';
import { successResponse, errorResponse } from '../utils/response.js';

const NATURES = ['Assets', 'Liabilities', 'Income', 'Expenses'];
const EXPANDED_NATURES = {
  'Direct Expenses': ['Expenses', true],
  'Indirect Expenses': ['Expenses', false],
  'Direct Income': ['Income', true],
  'Indirect Income': ['Income', false],
};
const GROUP_TEXT_FIELDS = ['alias', 'code', 'description', 'scheduleNumber', 'subGroupCode', 'mainGroup'];

function withGroupLock(companyId, work) {
  return withKeyedLock(`group-master:${companyId}`, work);
}

/** The Chart of Accounts fields that were sent, checked. A field that was not sent keeps its saved value. */
async function readGroupCoaFields(companyId, { subGroupCode, mainGroup }, groupId = null) {
  const fields = {};
  if (mainGroup !== undefined) fields.mainGroup = readMainGroup(mainGroup);
  if (subGroupCode !== undefined) {
    fields.subGroupCode = readSubGroupCode(subGroupCode);
    const other = fields.subGroupCode && (await AccountingGroup.findOne({
      company: companyId,
      subGroupCode: fields.subGroupCode,
      ...(groupId ? { _id: { $ne: groupId } } : {}),
    }).select('name').lean());
    if (other) {
      const err = new Error(`Sub-group code "${fields.subGroupCode}" is already used by "${other.name}".`);
      err.code = 'DUPLICATE_SUB_GROUP_CODE';
      err.statusCode = 400;
      throw err;
    }
  }
  return fields;
}

/** Every group below `groupId`, at any depth. */
async function getDescendantGroupIds(companyId, groupId) {
  const found = [];
  const seen = new Set([String(groupId)]);
  let level = [groupId];
  while (level.length > 0) {
    const children = await AccountingGroup.find({ company: companyId, parent: { $in: level } }).select('_id').lean();
    level = children.map((c) => c._id).filter((id) => !seen.has(String(id)));
    level.forEach((id) => seen.add(String(id)));
    found.push(...level);
  }
  return found;
}

/**
 * List accounting groups for a company.
 * Automatically seeds standard 28 groups if company is accessed for the first time.
 */
export async function listAccountingGroups(req, res, next) {
  try {
    const { companyId } = req.params;
    const { search, nature, view, isSystem, parent, status } = req.query;

    const company = await Company.findById(companyId);
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    // Ensure predefined groups are seeded
    await seedCompanyPredefinedGroups(companyId);

    // If tree view requested
    if (view === 'tree') {
      const tree = await buildGroupTree(companyId);
      return successResponse(res, tree);
    }

    const filter = { company: companyId };

    if (typeof search === 'string' && search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { alias: regex }, { code: regex }];
    }

    if (nature && ['Assets', 'Liabilities', 'Income', 'Expenses'].includes(nature)) {
      filter.nature = nature;
    }

    if (isSystem !== undefined) {
      filter.isSystem = isSystem === 'true';
    }

    if (parent !== undefined) {
      filter.parent = parent === 'null' || parent === '' ? null : parent;
    }

    if (status && ['active', 'inactive'].includes(status)) {
      filter.status = status;
    }

    const groups = await AccountingGroup.find(filter)
      .populate('parent', 'name nature affectsGrossProfit isSystem')
      .sort({ isSystem: -1, name: 1 })
      .lean();

    return successResponse(res, { count: groups.length, groups });
  } catch (error) {
    next(error);
  }
}

/**
 * Retrieve single accounting group with full lineage breadcrumb.
 */
export async function getAccountingGroup(req, res, next) {
  try {
    const { companyId, id } = req.params;

    const group = await AccountingGroup.findOne({ _id: id, company: companyId })
      .populate('parent', 'name nature affectsGrossProfit isSystem')
      .lean();

    if (!group) {
      return errorResponse(res, 'Accounting group not found.', 'NOT_FOUND', 404);
    }

    const childCount = await AccountingGroup.countDocuments({ company: companyId, parent: id });

    // Build ancestor lineage
    const lineage = [];
    let currentParent = group.parent;
    while (currentParent) {
      lineage.unshift({
        _id: currentParent._id,
        name: currentParent.name,
      });
      if (currentParent.parent) {
        currentParent = await AccountingGroup.findOne({ _id: currentParent.parent, company: companyId })
          .select('name parent')
          .lean();
      } else {
        break;
      }
    }

    return successResponse(res, {
      group: {
        ...group,
        childCount,
        lineage,
        path: [...lineage.map((l) => l.name), group.name].join(' \u2192 '),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new custom accounting group.
 */
export async function createAccountingGroup(req, res, next) {
  return withGroupLock(req.params.companyId, () => createAccountingGroupLocked(req, res, next));
}

async function createAccountingGroupLocked(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      name,
      alias,
      code,
      autoGenerateCode,
      parent,
      nature,
      affectsGrossProfit,
      isSubLedger,
      description,
      status,
      scheduleRequired,
      scheduleNumber,
      nettBalance,
      subGroupCode,
      mainGroup,
    } = withTextFields(req.body || {}, GROUP_TEXT_FIELDS);

    const trimmedName = cleanName(name, 'Group name');
    if (!trimmedName) {
      return errorResponse(res, 'Group name is required.', 'VALIDATION_ERROR', 400);
    }

    const trimmedCode = (code || '').trim();
    const shouldAutoGenerate = Boolean(autoGenerateCode) || !trimmedCode;

    // Check duplicate name within this company (case-insensitive)
    const existing = await AccountingGroup.findOne({
      company: companyId,
      name: { $regex: nameMatcher(trimmedName) },
    });

    if (existing) {
      return errorResponse(
        res,
        `An accounting group named "${trimmedName}" already exists in this company.`,
        'DUPLICATE_GROUP_NAME',
        400
      );
    }

    const coaFields = await readGroupCoaFields(companyId, { subGroupCode, mainGroup });

    // Auto-generate code atomically if requested or omitted, or check duplicate explicit code
    let finalCode = trimmedCode;
    if (shouldAutoGenerate) {
      finalCode = await allocateNextAccountingGroupCode(companyId);
    } else {
      const codeExists = await AccountingGroup.findOne({ company: companyId, code: finalCode });
      if (codeExists) {
        return errorResponse(
          res,
          `Group code "${finalCode}" is already used by another group in this company.`,
          'DUPLICATE_GROUP_CODE',
          400
        );
      }
      await syncSequenceFloor({
        companyId,
        ...MASTER_CODE_CONFIG.AccountingGroup,
        codeValue: finalCode,
      });
    }

    let resolvedNature = nature;
    let resolvedAffectsGross = affectsGrossProfit;
    let parentDoc = null;

    // Normalize expanded nature types if provided
    if (Object.hasOwn(EXPANDED_NATURES, resolvedNature)) {
      [resolvedNature, resolvedAffectsGross] = EXPANDED_NATURES[resolvedNature];
    }

    if (parent) {
      parentDoc = await AccountingGroup.findOne({ _id: parent, company: companyId });
      if (!parentDoc) {
        return errorResponse(res, 'Specified parent group does not exist in this company.', 'INVALID_PARENT', 400);
      }
      // Subgroups automatically inherit nature and affectsGrossProfit from parent
      resolvedNature = parentDoc.nature;
      resolvedAffectsGross = parentDoc.affectsGrossProfit;
    } else {
      // Primary group requires explicit nature
      if (!resolvedNature || !['Assets', 'Liabilities', 'Income', 'Expenses'].includes(resolvedNature)) {
        return errorResponse(
          res,
          'Primary groups must specify a valid nature (Assets, Liabilities, Income, Expenses).',
          'VALIDATION_ERROR',
          400
        );
      }
      // For Income / Expenses primary groups, affectsGrossProfit defines Trading vs P&L
      if (resolvedNature === 'Income' || resolvedNature === 'Expenses') {
        resolvedAffectsGross = resolvedAffectsGross ?? false;
      } else {
        resolvedAffectsGross = false;
      }
    }
    assertMainGroupNature(coaFields.mainGroup, resolvedNature, trimmedName);

    const newGroup = await AccountingGroup.create({
      company: companyId,
      name: trimmedName,
      alias: (alias || '').trim(),
      code: finalCode,
      parent: parent || null,
      nature: resolvedNature,
      affectsGrossProfit: Boolean(resolvedAffectsGross),
      isSubLedger: Boolean(isSubLedger),
      isSystem: false,
      status: status || 'active',
      scheduleRequired: Boolean(scheduleRequired) || Boolean((scheduleNumber || '').trim()),
      scheduleNumber: (scheduleNumber || '').trim(),
      nettBalance: Boolean(nettBalance),
      ...coaFields,
      description: (description || '').trim(),
    });

    const populated = await AccountingGroup.findById(newGroup._id).populate('parent', 'name nature affectsGrossProfit');
    return successResponse(res, { group: populated, message: 'Accounting group created successfully.' }, 201);
  } catch (error) {
    if (error.code === 11000) {
      const isDupCode = error.keyPattern && error.keyPattern.code;
      const msg = isDupCode
        ? 'Group code must be unique within the company.'
        : 'Group name must be unique within the company.';
      return errorResponse(res, msg, isDupCode ? 'DUPLICATE_GROUP_CODE' : 'DUPLICATE_GROUP_NAME', 400);
    }
    next(error);
  }
}

/**
 * Multiple Group creation workflow (Tally feature: creating bulk groups under a common parent).
 */
export async function createMultipleAccountingGroups(req, res, next) {
  return withGroupLock(req.params.companyId, () => createMultipleAccountingGroupsLocked(req, res, next));
}

async function createMultipleAccountingGroupsLocked(req, res, next) {
  try {
    const { companyId } = req.params;
    const { parentId, groups } = req.body;

    if (!Array.isArray(groups) || groups.length === 0) {
      return errorResponse(res, 'Groups array is required for bulk creation.', 'VALIDATION_ERROR', 400);
    }

    let parentDoc = null;
    if (parentId) {
      parentDoc = await AccountingGroup.findOne({ _id: parentId, company: companyId });
      if (!parentDoc) {
        return errorResponse(res, 'Specified parent group was not found.', 'INVALID_PARENT', 400);
      }
    }

    const created = [];
    const errors = [];

    for (let i = 0; i < groups.length; i++) {
      let item;
      let trimmedName;
      try {
        item = withTextFields(groups[i] || {}, ['alias', 'code', 'description']);
        trimmedName = cleanName(item.name, 'Group name');
      } catch (inputError) {
        errors.push({ row: i + 1, error: inputError.message });
        continue;
      }
      if (!trimmedName) {
        errors.push({ row: i + 1, error: 'Group name is required' });
        continue;
      }

      // Check existing in DB or batch
      const exists = await AccountingGroup.findOne({
        company: companyId,
        name: { $regex: nameMatcher(trimmedName) },
      });

      if (exists || created.some((c) => c.name.toLowerCase() === trimmedName.toLowerCase())) {
        errors.push({ row: i + 1, name: trimmedName, error: 'Duplicate group name' });
        continue;
      }

      const resolvedParentId = item.parentId || parentId || null;
      let targetParent = parentDoc;

      if (item.parentId && item.parentId !== parentId) {
        targetParent = await AccountingGroup.findOne({ _id: item.parentId, company: companyId }).catch(() => null);
        if (!targetParent) {
          errors.push({ row: i + 1, name: trimmedName, error: 'Specified parent group was not found' });
          continue;
        }
      }

      // Resolve accounting nature and affectsGrossProfit deterministically
      const classification = resolveGroupClassification(
        targetParent,
        trimmedName,
        item.nature || null,
        item.affectsGrossProfit || null
      );

      if (classification.isAmbiguous) {
        errors.push({
          row: i + 1,
          name: trimmedName,
          error: `Cannot automatically determine accounting nature for "${trimmedName}". Please select an explicit nature (Assets, Liabilities, Income, Expenses) or assign a suitable parent group.`,
          code: 'AMBIGUOUS_NATURE',
        });
        continue;
      }

      const nature = classification.nature;
      const affectsGrossProfit = classification.affectsGrossProfit;

      let codeToUse = (item.code || '').trim();
      if (item.autoGenerateCode || !codeToUse) {
        codeToUse = await allocateNextAccountingGroupCode(companyId);
      } else {
        if (await AccountingGroup.exists({ company: companyId, code: codeToUse })) {
          errors.push({ row: i + 1, name: trimmedName, error: `Group code "${codeToUse}" is already used` });
          continue;
        }
        await syncSequenceFloor({
          companyId,
          ...MASTER_CODE_CONFIG.AccountingGroup,
          codeValue: codeToUse,
        });
      }

      const doc = await AccountingGroup.create({
        company: companyId,
        name: trimmedName,
        alias: (item.alias || '').trim(),
        code: codeToUse,
        parent: resolvedParentId,
        nature,
        affectsGrossProfit,
        isSubLedger: Boolean(item.isSubLedger),
        isSystem: false,
        description: (item.description || '').trim(),
      });

      created.push(doc);
    }

    return successResponse(
      res,
      {
        createdCount: created.length,
        failedCount: errors.length,
        created,
        errors,
      },
      201
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Copy a single accounting group from a source company into this company (destination).
 */
export async function handleCopySingleGroup(req, res, next) {
  try {
    const destinationCompanyId = req.params.companyId;
    const { sourceCompanyId, sourceGroupId, destinationParentId, overrideName, name, alias, code, description, isSubLedger } = req.body;

    if (!sourceCompanyId || !sourceGroupId) {
      return errorResponse(res, 'sourceCompanyId and sourceGroupId are required.', 'VALIDATION_ERROR', 400);
    }

    // Verify user has access to source company (unless Super Admin)
    if (!req.isSuperAdmin) {
      const hasSourceAccess = req.user.assignedCompanies?.some(
        (id) => id.toString() === sourceCompanyId.toString()
      );
      if (!hasSourceAccess) {
        return errorResponse(res, 'You do not have access to the source company.', 'FORBIDDEN', 403);
      }
    }

    const copiedGroup = await copySingleGroup(sourceCompanyId, destinationCompanyId, sourceGroupId, {
      destinationParentId,
      overrideName,
      name,
      alias,
      code,
      description,
      isSubLedger,
    });

    return successResponse(res, {
      group: copiedGroup,
      message: `Group "${copiedGroup.name}" copied successfully to destination company.`,
    }, 201);
  } catch (error) {
    if (error.statusCode) {
      return errorResponse(res, error.message, error.code, error.statusCode, {
        missingParentName: error.missingParentName,
        sourceParentId: error.sourceParentId,
        existingGroupId: error.existingGroupId,
      });
    }
    next(error);
  }
}

/**
 * Preview groups to be copied from source company to destination company (dry-run).
 */
export async function handlePreviewCopyMultipleGroups(req, res, next) {
  try {
    const destinationCompanyId = req.params.companyId;
    const { sourceCompanyId, groupIds } = req.body;

    if (!sourceCompanyId || !Array.isArray(groupIds) || groupIds.length === 0) {
      return errorResponse(res, 'sourceCompanyId and non-empty groupIds array are required.', 'VALIDATION_ERROR', 400);
    }

    if (!req.isSuperAdmin) {
      const hasSourceAccess = req.user.assignedCompanies?.some(
        (id) => id.toString() === sourceCompanyId.toString()
      );
      if (!hasSourceAccess) {
        return errorResponse(res, 'You do not have access to the source company.', 'FORBIDDEN', 403);
      }
    }

    const preview = await previewCopyMultipleGroups(sourceCompanyId, destinationCompanyId, groupIds);
    return successResponse(res, { preview });
  } catch (error) {
    next(error);
  }
}

/**
 * Copy multiple accounting groups from source company to destination company.
 */
export async function handleCopyMultipleGroups(req, res, next) {
  try {
    const destinationCompanyId = req.params.companyId;
    const { sourceCompanyId, groupIds, parentMappings, duplicateHandling } = req.body;

    if (!sourceCompanyId || !Array.isArray(groupIds) || groupIds.length === 0) {
      return errorResponse(res, 'sourceCompanyId and non-empty groupIds array are required.', 'VALIDATION_ERROR', 400);
    }

    if (!req.isSuperAdmin) {
      const hasSourceAccess = req.user.assignedCompanies?.some(
        (id) => id.toString() === sourceCompanyId.toString()
      );
      if (!hasSourceAccess) {
        return errorResponse(res, 'You do not have access to the source company.', 'FORBIDDEN', 403);
      }
    }

    const result = await copyMultipleGroups(sourceCompanyId, destinationCompanyId, groupIds, {
      parentMappings,
      duplicateHandling: duplicateHandling || 'skip',
    });

    return successResponse(res, {
      message: `Successfully copied ${result.copiedCount} groups (${result.skippedCount} skipped).`,
      result,
    }, 201);
  } catch (error) {
    if (error.statusCode) {
      return errorResponse(res, error.message, error.code, error.statusCode, {
        missingParentName: error.missingParentName,
      });
    }
    next(error);
  }
}

/**
 * Alter an existing accounting group with protection for system groups and circularity checks.
 */
export async function updateAccountingGroup(req, res, next) {
  return withGroupLock(req.params.companyId, () => updateAccountingGroupLocked(req, res, next));
}

async function updateAccountingGroupLocked(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const {
      name: rawName,
      alias,
      code,
      parent,
      nature,
      affectsGrossProfit,
      isSubLedger,
      description,
      status,
      scheduleRequired,
      scheduleNumber,
      nettBalance,
      subGroupCode,
      mainGroup,
    } = withTextFields(req.body || {}, GROUP_TEXT_FIELDS);
    const name = cleanName(rawName, 'Group name');
    if (rawName !== undefined && !name) {
      return errorResponse(res, 'Group name is required.', 'VALIDATION_ERROR', 400);
    }

    const group = await AccountingGroup.findOne({ _id: id, company: companyId });
    if (!group) {
      return errorResponse(res, 'Accounting group not found.', 'NOT_FOUND', 404);
    }
    Object.assign(group, await readGroupCoaFields(companyId, { subGroupCode, mainGroup }, group._id));

    // System group protections
    if (group.isSystem) {
      // In Tally, system groups cannot be renamed, reparented, or nature altered
      if (name && nameKey(name) !== nameKey(group.name)) {
        return errorResponse(res, `Cannot rename standard predefined Tally group "${group.name}".`, 'PROTECTED_SYSTEM_GROUP', 400);
      }
      if (parent !== undefined && String(parent?._id || parent || '') !== String(group.parent || '')) {
        return errorResponse(res, `Cannot change parent of standard predefined Tally group "${group.name}".`, 'PROTECTED_SYSTEM_GROUP', 400);
      }
      if (nature && nature !== group.nature) {
        return errorResponse(res, `Cannot change accounting nature of standard predefined Tally group "${group.name}".`, 'PROTECTED_SYSTEM_GROUP', 400);
      }

      if (status === 'inactive') {
        return errorResponse(res, `Standard predefined group "${group.name}" cannot be deactivated.`, 'PROTECTED_SYSTEM_GROUP', 400);
      }

      // Safe fields on system groups
      if (alias !== undefined) group.alias = alias.trim();
      if (code !== undefined) {
        if (group.code) {
          assertCodeImmutable(group.code, code, 'Accounting Group');
        } else if (code.trim()) {
          group.code = code.trim();
        }
      }
      if (isSubLedger !== undefined) group.isSubLedger = Boolean(isSubLedger);
      if (description !== undefined) group.description = description.trim();
      if (status && ['active', 'inactive'].includes(status)) group.status = status;
      if (scheduleRequired !== undefined) group.scheduleRequired = Boolean(scheduleRequired);
      if (scheduleNumber !== undefined) group.scheduleNumber = group.scheduleRequired ? scheduleNumber.trim() : '';
      if (nettBalance !== undefined) group.nettBalance = Boolean(nettBalance);
      assertMainGroupNature(group.mainGroup, group.nature, group.name);

      await group.save();
      const updated = await AccountingGroup.findById(group._id).populate('parent', 'name nature affectsGrossProfit');
      return successResponse(res, { group: updated, message: 'System group details updated successfully.' });
    }

    // Custom user group alteration
    if (name && name !== group.name) {
      const trimmedName = name;
      const duplicate = await AccountingGroup.findOne({
        _id: { $ne: group._id },
        company: companyId,
        name: { $regex: nameMatcher(trimmedName) },
      });

      if (duplicate) {
        return errorResponse(
          res,
          `An accounting group named "${trimmedName}" already exists in this company.`,
          'DUPLICATE_GROUP_NAME',
          400
        );
      }
      group.name = trimmedName;
    }

    // Code immutability & uniqueness check
    if (code !== undefined) {
      const trimmedCode = code.trim();
      if (group.code) {
        assertCodeImmutable(group.code, trimmedCode, 'Accounting Group');
      } else if (trimmedCode) {
        const codeExists = await AccountingGroup.findOne({
          _id: { $ne: group._id },
          company: companyId,
          code: trimmedCode,
        });
        if (codeExists) {
          return errorResponse(res, `Group code "${trimmedCode}" is already used by another group.`, 'DUPLICATE_GROUP_CODE', 400);
        }
        group.code = trimmedCode;
      }
    }

    const previousNature = group.nature;
    const previousAffectsGross = Boolean(group.affectsGrossProfit);

    // Handle parent change with circular hierarchy prevention
    if (parent !== undefined) {
      const newParentId = parent ? (parent._id || parent).toString() : null;
      const currentParentId = group.parent ? group.parent.toString() : null;

      if (newParentId !== currentParentId) {
        if (newParentId) {
          // Circular hierarchy check
          const isCircular = await isDescendantOrSelf(companyId, newParentId, group._id);
          if (isCircular) {
            return errorResponse(
              res,
              'Circular reference detected: A group cannot be assigned as a subgroup of itself or one of its descendants.',
              'CIRCULAR_HIERARCHY',
              400
            );
          }

          const parentDoc = await AccountingGroup.findOne({ _id: newParentId, company: companyId });
          if (!parentDoc) {
            return errorResponse(res, 'Specified parent group does not exist.', 'INVALID_PARENT', 400);
          }

          group.parent = parentDoc._id;
          group.nature = parentDoc.nature;
          group.affectsGrossProfit = parentDoc.affectsGrossProfit;
        } else {
          // Changed to Primary group
          group.parent = null;
        }
      }
    }

    // Only a primary group has its own nature; a subgroup always follows its parent
    if (!group.parent && (nature || affectsGrossProfit !== undefined)) {
      let updatedNature = nature || group.nature;
      let updatedAffectsGross = affectsGrossProfit;
      if (Object.hasOwn(EXPANDED_NATURES, updatedNature)) {
        [updatedNature, updatedAffectsGross] = EXPANDED_NATURES[updatedNature];
      }
      if (!NATURES.includes(updatedNature)) {
        return errorResponse(res, 'Nature must be Assets, Liabilities, Income or Expenses.', 'VALIDATION_ERROR', 400);
      }
      group.nature = updatedNature;
      if (updatedAffectsGross !== undefined) group.affectsGrossProfit = Boolean(updatedAffectsGross);
    }
    if (!['Income', 'Expenses'].includes(group.nature)) group.affectsGrossProfit = false;

    if (alias !== undefined) group.alias = alias.trim();
    if (isSubLedger !== undefined) group.isSubLedger = Boolean(isSubLedger);
    if (description !== undefined) group.description = description.trim();
    if (status && ['active', 'inactive'].includes(status)) group.status = status;
    if (scheduleNumber !== undefined) {
      group.scheduleNumber = scheduleNumber.trim();
      if (group.scheduleNumber) group.scheduleRequired = true;
    }
    if (scheduleRequired !== undefined) {
      group.scheduleRequired = Boolean(scheduleRequired) || Boolean(group.scheduleNumber);
    }
    if (nettBalance !== undefined) group.nettBalance = Boolean(nettBalance);

    assertMainGroupNature(group.mainGroup, group.nature, group.name);
    if (group.nature !== previousNature) {
      const below = await AccountingGroup.find({
        company: companyId,
        _id: { $in: await getDescendantGroupIds(companyId, group._id) },
        mainGroup: { $gt: '' },
      }).select('name mainGroup').lean();
      below.forEach((child) => assertMainGroupNature(child.mainGroup, group.nature, child.name));
    }

    await group.save();

    const warnings = [];
    if (group.nature !== previousNature || Boolean(group.affectsGrossProfit) !== previousAffectsGross) {
      const descendantIds = await getDescendantGroupIds(companyId, group._id);
      await AccountingGroup.updateMany(
        { company: companyId, _id: { $in: descendantIds } },
        { $set: { nature: group.nature, affectsGrossProfit: Boolean(group.affectsGrossProfit) } }
      );
      if (group.nature !== previousNature) {
        const ledgers = await Ledger.find({ company: companyId, group: { $in: [group._id, ...descendantIds] } })
          .select('_id')
          .lean();
        const used = await Voucher.exists({
          company: companyId,
          status: 'posted',
          'entries.ledger': { $in: ledgers.map((l) => l._id) },
        });
        if (used) {
          warnings.push(
            `"${group.name}" moved from ${previousNature} to ${group.nature}. Earlier vouchers of its ledgers will now appear under ${group.nature} in every report, including past periods.`
          );
        }
      }
    }

    const updated = await AccountingGroup.findById(group._id).populate('parent', 'name nature affectsGrossProfit');
    return successResponse(res, { group: updated, message: 'Accounting group altered successfully.', warnings });
  } catch (error) {
    if (error.code === 11000) {
      const isDupCode = error.keyPattern && error.keyPattern.code;
      const msg = isDupCode
        ? 'Group code must be unique within the company.'
        : 'Group name must be unique within the company.';
      return errorResponse(res, msg, isDupCode ? 'DUPLICATE_GROUP_CODE' : 'DUPLICATE_GROUP_NAME', 400);
    }
    next(error);
  }
}

/**
 * Get next sequential group code for a company
 */
export async function getNextGroupCode(req, res, next) {
  try {
    const { companyId } = req.params;
    const nextCode = await getNextAccountingGroupCode(companyId);
    return successResponse(res, { nextCode });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a custom accounting group. Predefined groups and groups with children are protected.
 */
export async function deleteAccountingGroup(req, res, next) {
  try {
    const { companyId, id } = req.params;

    const validation = await validateGroupDeletion(companyId, id);
    if (!validation.canDelete) {
      return errorResponse(res, validation.reason, 'CANNOT_DELETE_GROUP', validation.status || 400);
    }

    await AccountingGroup.findByIdAndDelete(id);

    try {
      await AuditLog.create({
        company: companyId,
        performedBy: req.user?._id || null,
        action: 'ACCOUNTING_GROUP_DELETED',
        targetType: 'AccountingGroup',
        targetId: validation.group._id || id,
        targetName: validation.group.name,
        ipAddress: getClientIp(req),
        details: { code: validation.group.code, nature: validation.group.nature },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on accounting group delete:', auditErr.message);
    }

    return successResponse(res, { message: `Accounting group "${validation.group.name}" deleted successfully.` });
  } catch (error) {
    next(error);
  }
}

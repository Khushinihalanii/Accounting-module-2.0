import AccountingGroup, { PREDEFINED_ACCOUNTING_GROUPS } from '../models/AccountingGroup.js';
import Ledger from '../models/Ledger.js';
import { MAIN_GROUP_NATURE } from '../utils/chartOfAccounts.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
} from './codeGeneratorService.js';

/**
 * Initializes the standard 28 predefined Tally.ERP 9 groups for a company
 * Idempotent: safe to run multiple times without creating duplicates.
 */
export async function seedCompanyPredefinedGroups(companyId) {
  if (!companyId) throw new Error('Company ID is required to seed accounting groups');

  const existingCount = await AccountingGroup.countDocuments({ company: companyId });
  if (existingCount >= 28) {
    return { seeded: false, count: existingCount, message: 'Accounting groups already initialized.' };
  }

  // Phase 1: Insert 15 Primary Groups (parentName is null)
  const primaryDefs = PREDEFINED_ACCOUNTING_GROUPS.filter((g) => g.parentName === null);
  const primaryDocsMap = new Map();

  for (const def of primaryDefs) {
    let group = await AccountingGroup.findOne({
      company: companyId,
      name: { $regex: new RegExp(`^${def.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });

    if (!group) {
      const code = await allocateNextAccountingGroupCode(companyId);
      group = await AccountingGroup.create({
        company: companyId,
        name: def.name,
        code,
        parent: null,
        nature: def.nature,
        affectsGrossProfit: def.affectsGrossProfit,
        isSubLedger: def.isSubLedger,
        isSystem: true,
        description: def.description,
      });
    }
    primaryDocsMap.set(def.name, group);
  }

  // Phase 2: Insert 13 Subgroups with parent references
  const subDefs = PREDEFINED_ACCOUNTING_GROUPS.filter((g) => g.parentName !== null);
  for (const def of subDefs) {
    const parentDoc = primaryDocsMap.get(def.parentName);
    if (!parentDoc) {
      console.warn(`[AccountingGroupService] Parent "${def.parentName}" not found for "${def.name}"`);
      continue;
    }

    const existingSub = await AccountingGroup.findOne({
      company: companyId,
      name: { $regex: new RegExp(`^${def.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });

    if (!existingSub) {
      const code = await allocateNextAccountingGroupCode(companyId);
      await AccountingGroup.create({
        company: companyId,
        name: def.name,
        code,
        parent: parentDoc._id,
        nature: def.nature || parentDoc.nature,
        affectsGrossProfit: def.affectsGrossProfit ?? parentDoc.affectsGrossProfit,
        isSubLedger: def.isSubLedger,
        isSystem: true,
        description: def.description,
      });
    }
  }

  const finalCount = await AccountingGroup.countDocuments({ company: companyId });
  return { seeded: true, count: finalCount, message: '28 Predefined Tally accounting groups initialized successfully.' };
}

/**
 * Checks whether potentialParentId is equal to targetGroupId or is a descendant of targetGroupId.
 * Essential for preventing circular parent-child loops in tree hierarchies.
 */
export async function isDescendantOrSelf(companyId, potentialParentId, targetGroupId) {
  if (!potentialParentId || !targetGroupId) return false;
  if (potentialParentId.toString() === targetGroupId.toString()) return true;

  let currentId = potentialParentId;
  const visited = new Set([targetGroupId.toString()]);

  while (currentId) {
    if (visited.has(currentId.toString())) return true;
    visited.add(currentId.toString());

    const node = await AccountingGroup.findOne({ _id: currentId, company: companyId }).select('parent').lean();
    if (!node || !node.parent) break;
    currentId = node.parent;
  }

  return false;
}

/**
 * Builds the complete hierarchy tree for a company's accounting groups.
 */
export async function buildGroupTree(companyId) {
  const groups = await AccountingGroup.find({ company: companyId })
    .sort({ isSystem: -1, name: 1 })
    .lean();

  const idMap = new Map();
  const roots = [];

  // Initialize node structure
  for (const g of groups) {
    idMap.set(g._id.toString(), {
      ...g,
      children: [],
      subgroupCount: 0,
      path: g.name,
      level: 0,
    });
  }

  // Populate children and calculate path
  for (const g of groups) {
    const node = idMap.get(g._id.toString());
    if (g.parent && idMap.has(g.parent.toString())) {
      const parentNode = idMap.get(g.parent.toString());
      node.level = parentNode.level + 1;
      node.path = `${parentNode.path} \u2192 ${node.name}`;
      parentNode.children.push(node);
      parentNode.subgroupCount += 1;
    } else {
      roots.push(node);
    }
  }

  // Sort children canonically
  const sortTree = (nodes) => {
    nodes.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children && n.children.length > 0) {
        sortTree(n.children);
      }
    }
  };

  sortTree(roots);
  return { roots, totalGroups: groups.length };
}

/**
 * Validates whether an accounting group can be safely deleted.
 */
export async function validateGroupDeletion(companyId, groupId) {
  const group = await AccountingGroup.findOne({ _id: groupId, company: companyId });
  if (!group) {
    return { canDelete: false, reason: 'Accounting group not found.', status: 404 };
  }

  if (group.isSystem) {
    return {
      canDelete: false,
      reason: `"${group.name}" is a protected Tally system group and cannot be deleted.`,
      status: 403,
    };
  }

  const childCount = await AccountingGroup.countDocuments({ company: companyId, parent: groupId });
  if (childCount > 0) {
    return {
      canDelete: false,
      reason: `Cannot delete group "${group.name}". It has ${childCount} child sub-group(s) assigned under it. Move or delete child groups first.`,
      status: 400,
    };
  }

  const ledgerCount = await Ledger.countDocuments({ company: companyId, group: groupId });
  if (ledgerCount > 0) {
    return {
      canDelete: false,
      reason: `Cannot delete group "${group.name}". It is linked to ${ledgerCount} ledger(s). Move or delete linked ledgers first.`,
      status: 400,
    };
  }

  return { canDelete: true, group };
}

/**
 * Previews the next sequential group code for a company (e.g. GRP-001, GRP-002, etc.)
 */
export async function getNextAccountingGroupCode(companyId) {
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.AccountingGroup,
    model: AccountingGroup,
  });
  return result.code;
}

/**
 * Atomically allocates the next sequential group code for a company using MasterSequence.
 */
export async function allocateNextAccountingGroupCode(companyId) {
  const result = await allocateNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.AccountingGroup,
    model: AccountingGroup,
  });
  return result.code;
}

/**
 * Topologically sort groups so parents appear before children.
 */
export function topologicalSortGroups(groups) {
  const groupMap = new Map(groups.map((g) => [g._id.toString(), g]));
  const visited = new Set();
  const sorted = [];

  function visit(group) {
    const id = group._id.toString();
    if (visited.has(id)) return;

    if (group.parent) {
      const parentId = group.parent.toString();
      if (groupMap.has(parentId)) {
        visit(groupMap.get(parentId));
      }
    }

    visited.add(id);
    sorted.push(group);
  }

  for (const group of groups) {
    visit(group);
  }

  return sorted;
}

/**
 * Copy a single accounting group from source company to destination company.
 * Strictly copies definition and configuration, not transactions or ledgers.
 */
export async function copySingleGroup(sourceCompanyId, destinationCompanyId, sourceGroupId, options = {}) {
  const isSameCompany = sourceCompanyId.toString() === destinationCompanyId.toString();

  const sourceGroup = await AccountingGroup.findOne({
    _id: sourceGroupId,
    company: sourceCompanyId,
  });

  if (!sourceGroup) {
    const err = new Error('Source accounting group not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const targetName = (options.name || options.overrideName || (isSameCompany ? `${sourceGroup.name} (Copy)` : sourceGroup.name)).trim();

  // Validate duplicate name in destination company
  const existingInDest = await AccountingGroup.findOne({
    company: destinationCompanyId,
    name: { $regex: new RegExp(`^${targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
  });

  if (existingInDest) {
    const err = new Error(`An accounting group named "${targetName}" already exists in the destination company.`);
    err.code = 'DUPLICATE_GROUP_NAME';
    err.statusCode = 400;
    err.existingGroupId = existingInDest._id;
    throw err;
  }

  let destinationParentId = null;

  if (options.destinationParentId !== undefined) {
    if (options.destinationParentId) {
      const destParent = await AccountingGroup.findOne({
        _id: options.destinationParentId,
        company: destinationCompanyId,
      });
      if (!destParent) {
        const err = new Error('Specified destination parent group does not exist in destination company.');
        err.code = 'INVALID_DESTINATION_PARENT';
        err.statusCode = 400;
        throw err;
      }
      destinationParentId = destParent._id;
    } else {
      destinationParentId = null;
    }
  } else if (isSameCompany) {
    destinationParentId = sourceGroup.parent || null;
  } else if (sourceGroup.parent) {
    const sourceParent = await AccountingGroup.findById(sourceGroup.parent);

    if (sourceParent) {
      const matchingDestParent = await AccountingGroup.findOne({
        company: destinationCompanyId,
        name: { $regex: new RegExp(`^${sourceParent.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });

      if (matchingDestParent) {
        destinationParentId = matchingDestParent._id;
      } else {
        const err = new Error(
          `Parent group "${sourceParent.name}" does not exist in destination company. Please select a suitable destination parent or create "${sourceParent.name}" first in the destination company.`
        );
        err.code = 'MISSING_DESTINATION_PARENT';
        err.statusCode = 400;
        err.missingParentName = sourceParent.name;
        err.sourceParentId = sourceParent._id;
        throw err;
      }
    }
  }

  // Generate unique code for destination group
  let newCode = (options.code || '').trim();
  if (newCode) {
    const codeInUse = await AccountingGroup.findOne({
      company: destinationCompanyId,
      code: newCode,
    });
    if (codeInUse) {
      const err = new Error(`Group code "${newCode}" is already used by another group in this company.`);
      err.code = 'DUPLICATE_GROUP_CODE';
      err.statusCode = 400;
      throw err;
    }
  } else if (!isSameCompany && sourceGroup.code) {
    const codeInUse = await AccountingGroup.findOne({
      company: destinationCompanyId,
      code: sourceGroup.code,
    });
    if (!codeInUse) {
      newCode = sourceGroup.code;
    } else {
      newCode = await getNextAccountingGroupCode(destinationCompanyId);
    }
  } else {
    newCode = await getNextAccountingGroupCode(destinationCompanyId);
  }

  let resolvedNature = sourceGroup.nature;
  let resolvedAffectsGross = Boolean(sourceGroup.affectsGrossProfit);
  if (destinationParentId) {
    const destParentDoc = await AccountingGroup.findById(destinationParentId);
    if (destParentDoc) {
      resolvedNature = destParentDoc.nature;
      resolvedAffectsGross = Boolean(destParentDoc.affectsGrossProfit);
    }
  }

  // A sub-group code is unique in a company, so it is carried over only when it is still free
  const sourceSubGroupCode = sourceGroup.subGroupCode || '';
  const subGroupCodeTaken =
    sourceSubGroupCode && (await AccountingGroup.exists({ company: destinationCompanyId, subGroupCode: sourceSubGroupCode }));

  const newGroup = await AccountingGroup.create({
    company: destinationCompanyId,
    name: targetName,
    alias: (options.alias !== undefined ? options.alias : sourceGroup.alias || '').trim(),
    code: newCode,
    parent: destinationParentId,
    nature: resolvedNature,
    affectsGrossProfit: resolvedAffectsGross,
    isSubLedger: options.isSubLedger !== undefined ? Boolean(options.isSubLedger) : Boolean(sourceGroup.isSubLedger),
    isSystem: false,
    status: 'active',
    scheduleRequired: Boolean(sourceGroup.scheduleRequired),
    scheduleNumber: (sourceGroup.scheduleNumber || '').trim(),
    nettBalance: Boolean(sourceGroup.nettBalance),
    subGroupCode: subGroupCodeTaken ? '' : sourceSubGroupCode,
    mainGroup: MAIN_GROUP_NATURE[sourceGroup.mainGroup] === resolvedNature ? sourceGroup.mainGroup : '',
    description: (options.description !== undefined ? options.description : sourceGroup.description || '').trim(),
  });

  const populated = await AccountingGroup.findById(newGroup._id).populate('parent', 'name nature affectsGrossProfit');
  return populated;
}

/**
 * Preview multiple groups to be copied (dry-run).
 */
export async function previewCopyMultipleGroups(sourceCompanyId, destinationCompanyId, groupIds) {
  const groups = await AccountingGroup.find({
    _id: { $in: groupIds },
    company: sourceCompanyId,
  }).populate('parent', 'name nature');

  const selectedIds = new Set(groups.map((g) => g._id.toString()));

  const preview = [];

  for (const group of groups) {
    const trimmedName = group.name.trim();

    // Check duplicate in destination
    const existingInDest = await AccountingGroup.findOne({
      company: destinationCompanyId,
      name: { $regex: new RegExp(`^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });

    if (existingInDest) {
      preview.push({
        sourceGroupId: group._id,
        name: group.name,
        nature: group.nature,
        parentName: group.parent?.name || null,
        status: 'duplicate',
        reason: `Group "${group.name}" already exists in destination company.`,
      });
      continue;
    }

    // Check parent resolution
    if (group.parent) {
      const parentInBatch = selectedIds.has(group.parent._id.toString());
      if (parentInBatch) {
        preview.push({
          sourceGroupId: group._id,
          name: group.name,
          nature: group.nature,
          parentName: group.parent.name,
          status: 'ready',
          reason: `Parent "${group.parent.name}" will be copied in this batch.`,
        });
        continue;
      }

      // Check if parent exists in destination company
      const destParent = await AccountingGroup.findOne({
        company: destinationCompanyId,
        name: { $regex: new RegExp(`^${group.parent.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });

      if (destParent) {
        preview.push({
          sourceGroupId: group._id,
          name: group.name,
          nature: group.nature,
          parentName: group.parent.name,
          status: 'ready',
          reason: `Parent "${group.parent.name}" exists in destination company.`,
        });
      } else {
        preview.push({
          sourceGroupId: group._id,
          name: group.name,
          nature: group.nature,
          parentName: group.parent.name,
          sourceParentId: group.parent._id,
          status: 'missing_parent',
          reason: `Parent "${group.parent.name}" does not exist in destination company.`,
        });
      }
    } else {
      preview.push({
        sourceGroupId: group._id,
        name: group.name,
        nature: group.nature,
        parentName: null,
        status: 'ready',
        reason: 'Top-level Primary group ready to copy.',
      });
    }
  }

  return preview;
}

/**
 * Copy multiple groups with topological sorting, hierarchy preservation, and rollback on error.
 */
export async function copyMultipleGroups(sourceCompanyId, destinationCompanyId, groupIds, options = {}) {
  if (sourceCompanyId.toString() === destinationCompanyId.toString()) {
    const err = new Error('Source company and destination company must be different.');
    err.code = 'SAME_COMPANY';
    err.statusCode = 400;
    throw err;
  }

  const groups = await AccountingGroup.find({
    _id: { $in: groupIds },
    company: sourceCompanyId,
  });

  if (!groups || groups.length === 0) {
    const err = new Error('No valid source groups selected to copy.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Topologically sort: parents before children
  const sortedGroups = topologicalSortGroups(groups);

  const copiedIdMap = new Map(); // sourceGroupId -> destinationGroupId
  const createdDocs = [];
  const skippedDocs = [];
  const parentMappings = options.parentMappings || {}; // sourceGroupId -> destinationParentId

  try {
    for (const group of sortedGroups) {
      const trimmedName = group.name.trim();

      // Check duplicate in destination
      const existingInDest = await AccountingGroup.findOne({
        company: destinationCompanyId,
        name: { $regex: new RegExp(`^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });

      if (existingInDest) {
        if (options.duplicateHandling === 'skip' || !options.duplicateHandling) {
          copiedIdMap.set(group._id.toString(), existingInDest._id);
          skippedDocs.push({
            _id: group._id,
            name: group.name,
            reason: 'Already exists in destination company (skipped).',
          });
          continue;
        } else {
          const err = new Error(`Group "${group.name}" already exists in destination company.`);
          err.code = 'DUPLICATE_GROUP_NAME';
          err.statusCode = 400;
          throw err;
        }
      }

      let destinationParentId = null;

      if (group.parent) {
        const parentIdStr = group.parent.toString();

        if (copiedIdMap.has(parentIdStr)) {
          // Parent was copied or skipped earlier in this batch
          destinationParentId = copiedIdMap.get(parentIdStr);
        } else if (parentMappings[group._id.toString()]) {
          destinationParentId = parentMappings[group._id.toString()];
        } else {
          // Find matching parent by name in destination
          const sourceParent = await AccountingGroup.findById(group.parent);
          if (sourceParent) {
            const destParent = await AccountingGroup.findOne({
              company: destinationCompanyId,
              name: { $regex: new RegExp(`^${sourceParent.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
            });
            if (destParent) {
              destinationParentId = destParent._id;
            } else {
              const err = new Error(
                `Parent group "${sourceParent.name}" does not exist in destination company for child "${group.name}".`
              );
              err.code = 'MISSING_DESTINATION_PARENT';
              err.statusCode = 400;
              err.missingParentName = sourceParent.name;
              throw err;
            }
          }
        }
      }

      const newDoc = await AccountingGroup.create({
        company: destinationCompanyId,
        name: trimmedName,
        alias: (group.alias || '').trim(),
        code: (group.code || '').trim(),
        parent: destinationParentId,
        nature: group.nature,
        affectsGrossProfit: Boolean(group.affectsGrossProfit),
        isSubLedger: Boolean(group.isSubLedger),
        isSystem: false,
        description: (group.description || '').trim(),
      });

      createdDocs.push(newDoc);
      copiedIdMap.set(group._id.toString(), newDoc._id);
    }

    return {
      success: true,
      copiedCount: createdDocs.length,
      skippedCount: skippedDocs.length,
      copied: createdDocs,
      skipped: skippedDocs,
    };
  } catch (error) {
    // Rollback: delete any groups created during this failed batch
    if (createdDocs.length > 0) {
      await AccountingGroup.deleteMany({
        _id: { $in: createdDocs.map((d) => d._id) },
        company: destinationCompanyId,
      });
    }
    throw error;
  }
}


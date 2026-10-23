import AccountingGroup, { PREDEFINED_ACCOUNTING_GROUPS } from '../models/AccountingGroup.js';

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
      group = await AccountingGroup.create({
        company: companyId,
        name: def.name,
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
      await AccountingGroup.create({
        company: companyId,
        name: def.name,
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

  return { canDelete: true, group };
}

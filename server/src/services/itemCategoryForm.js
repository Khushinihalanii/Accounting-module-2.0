import ItemCategory from '../models/ItemCategory.js';
import { cleanName } from '../utils/textInput.js';
import { itemError, readReference } from './stockItemForm.js';

/** Grand Parent > Parent > Item Category. The grand parent is not stored: it is always the parent of the parent. */
export const MAX_CATEGORY_LEVELS = 3;

/** A category cannot be under itself or under one of its own sub-categories, and the tree has at most three levels. */
async function assertValidParent(companyId, parentId, category) {
  const all = await ItemCategory.find({ company: companyId }).select('parent').lean();
  const parentOf = new Map(all.map((c) => [String(c._id), c.parent ? String(c.parent) : null]));
  const ownId = category ? String(category._id) : null;

  const above = new Set();
  for (let id = String(parentId); id && !above.has(id); id = parentOf.get(id)) {
    if (id === ownId) {
      throw itemError('Parent Category cannot be the category itself or one of its sub-categories.', 400, 'CATEGORY_LOOP');
    }
    above.add(id);
  }

  let below = 0;
  let level = ownId ? [ownId] : [];
  while (level.length && below < MAX_CATEGORY_LEVELS) {
    const parents = level;
    level = all.filter((c) => c.parent && parents.includes(String(c.parent))).map((c) => String(c._id));
    if (level.length) below++;
  }

  if (above.size + 1 + below > MAX_CATEGORY_LEVELS) {
    throw itemError(
      `Categories can have ${MAX_CATEGORY_LEVELS} levels only: Grand Parent, Parent and Item Category. Select a higher parent.`,
      400,
      'CATEGORY_TOO_DEEP'
    );
  }
}

/** Reads and checks the Item Category form. Only the fields that were sent are returned, so a partial update stays partial. */
export async function readItemCategoryForm(companyId, data, existing = null) {
  const changes = {};

  if (!existing || data.name !== undefined) {
    const name = cleanName(data.name, 'Category name');
    if (!name) throw itemError('Category name is required.');
    if (name.length > 100) throw itemError('Category name cannot exceed 100 characters.');
    changes.name = name;
  }

  if (data.description !== undefined) {
    const description = data.description === null ? '' : data.description;
    if (typeof description !== 'string') throw itemError('Description must be text.');
    if (description.trim().length > 300) throw itemError('Description cannot exceed 300 characters.');
    changes.description = description.trim();
  }

  if (data.status !== undefined) {
    if (!['active', 'inactive'].includes(data.status)) throw itemError('Status must be Active or Inactive.');
    changes.status = data.status;
  }

  if (data.parent !== undefined) {
    const parent = await readReference(ItemCategory, companyId, data.parent, 'Parent Category', existing?.parent);
    // A parent that did not change is left alone, so older records can still be edited
    if (parent && String(parent) !== String(existing?.parent || '')) await assertValidParent(companyId, parent, existing);
    changes.parent = parent;
  }

  return changes;
}

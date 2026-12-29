import { selectableRecords } from './stockItem.js';

/** Item Category form rules. The server checks everything again. */

/** Grand Parent > Parent > Item Category. */
const MAX_LEVELS = 3;

const idOf = (record) => record?._id || record || '';

export function categoryToForm(category = null) {
  return {
    name: category?.name || '',
    parent: idOf(category?.parent),
    description: category?.description || '',
    status: category?.status || 'active',
  };
}

export function validateCategoryForm(form) {
  return form.name.trim() ? {} : { name: 'Enter the category name.' };
}

export function categoryPayload(form) {
  return { name: form.name.trim(), parent: form.parent || null, description: form.description.trim(), status: form.status };
}

/**
 * Categories that can be the parent of `category` (null = a new one): active, not the category itself or one of its
 * sub-categories, and high enough that no more than three levels result. The parent it already has always stays.
 */
export function parentChoices(categories, category = null) {
  const parentOf = new Map(categories.map((c) => [c._id, idOf(c.parent)]));
  const chain = (id) => {
    const ids = [];
    for (let next = id; next && !ids.includes(next); next = parentOf.get(next)) ids.push(next);
    return ids;
  };

  const ownId = category?._id;
  const chains = categories.map((c) => chain(c._id));
  // Levels from the category down to its lowest sub-category, itself included
  const height = Math.max(1, ...chains.map((ids) => ids.indexOf(ownId) + 1));
  const fits = categories.filter((c, i) => !chains[i].includes(ownId) && chains[i].length + height <= MAX_LEVELS);
  return selectableRecords(fits, category?.parent);
}

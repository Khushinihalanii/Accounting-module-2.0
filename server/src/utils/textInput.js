function badText(label) {
  const err = new Error(`${label} must be text.`);
  err.code = 'VALIDATION_ERROR';
  err.statusCode = 400;
  return err;
}

/** Returns a name with outer spaces removed and repeated inner spaces reduced to one. */
export function cleanName(value, label = 'Name') {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' && typeof value !== 'number') throw badText(label);
  return String(value).replace(/\s+/g, ' ').trim();
}

/** Key used to decide whether two names are the same. */
export function nameKey(value) {
  return cleanName(value).toLowerCase();
}

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive exact match that also ignores repeated or outer spaces in saved names. */
export function nameMatcher(value) {
  const pattern = cleanName(value).split(' ').map(escapeRegex).join('\\s+');
  return new RegExp(`^\\s*${pattern}\\s*$`, 'i');
}

/**
 * Copies `source` with the listed fields turned into strings, so later `.trim()` calls are safe.
 * Missing fields stay missing; null becomes ''; lists and objects are refused with a 400 error.
 */
export function withTextFields(source, fields) {
  if (!source || typeof source !== 'object') return source;
  const copy = { ...source };
  for (const field of fields) {
    const value = copy[field];
    if (value === undefined) continue;
    if (value === null) copy[field] = '';
    else if (typeof value === 'object') throw badText(field);
    else copy[field] = String(value);
  }
  return copy;
}

/**
 * Shared safe regex escaping helper for MongoDB `$regex` and RegExp queries.
 */

const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;

/**
 * Escapes user-supplied search strings for safe literal matching in RegExp / `$regex`.
 * Rejects non-string values (e.g. NoSQL operator objects) and caps input length
 * to prevent ReDoS or oversized pattern compilation.
 *
 * @param {*} input
 * @param {number} [maxLength=100]
 * @returns {string}
 */
export function escapeRegex(input, maxLength = 100) {
    if (typeof input !== 'string') return '';
    const trimmed = input.trim().slice(0, maxLength);
    if (!trimmed) return '';
    return trimmed.replace(REGEX_SPECIAL_CHARS, '\\$&');
}

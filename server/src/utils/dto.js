/**
 * DTO allowlisting and scalar query-filter sanitization helpers
 * to prevent Mass Assignment and NoSQL operator injection.
 */

import mongoose from 'mongoose';

/**
 * Picks only explicitly permitted fields from an input object.
 *
 * @param {Record<string, any>} source
 * @param {string[]} allowedFields
 * @returns {Record<string, any>}
 */
export function pickAllowedFields(source, allowedFields) {
    const out = {};
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        return out;
    }
    for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
            out[field] = source[field];
        }
    }
    return out;
}

/**
 * Ensures a query parameter intended as a scalar string filter is not a Mongo operator object.
 *
 * @param {*} val
 * @returns {string|null}
 */
export function sanitizeScalarFilter(val) {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed || null;
}

/**
 * Restricts dynamic sort field names to an explicit allowlist.
 *
 * @param {*} field
 * @param {string[]} allowedFields
 * @param {string} [fallback='createdAt']
 * @returns {string}
 */
export function safeSortField(field, allowedFields, fallback = 'createdAt') {
    if (typeof field !== 'string') return fallback;
    const trimmed = field.trim();
    return allowedFields.includes(trimmed) ? trimmed : fallback;
}

/**
 * Validates an ObjectId reference and verifies ownership within the company filter.
 *
 * @param {import('mongoose').Model} Model
 * @param {*} id
 * @param {Record<string, any>} companyFilter
 * @param {string} label
 */
export async function assertScopedRefExists(Model, id, companyFilter, label) {
    if (!id) return null;
    if (!mongoose.Types.ObjectId.isValid(id)) {
        const err = new Error(`Invalid ${label} ID format.`);
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
    }
    const exists = await Model.exists({ _id: id, ...companyFilter });
    if (!exists) {
        const err = new Error(`Selected ${label} does not exist or does not belong to this company.`);
        err.statusCode = 400;
        err.code = 'INVALID_REFERENCE';
        throw err;
    }
    return id;
}

import { MEASURED_UOM_TYPES } from '../config/uomTypes.js';

/**
 * Standard conversions of the UOM Master. `units` is a Map of unit id to unit; a unit says how many of its base unit it
 * holds, and the base can have a base again (Quintal > KG > GM). The client has the same rules in `utils/uom.js`.
 */

export const unitMap = (units) => new Map(units.map((unit) => [String(unit._id), unit]));

/** The unit itself and every base above it, each with how many of that base one unit holds. */
function basesOf(units, id) {
  const bases = new Map();
  let factor = 1;
  let next = String(id);
  while (next && !bases.has(next)) {
    bases.set(next, factor);
    const unit = units.get(next);
    factor *= Number(unit?.conversionFactor) || 0;
    next = unit?.baseUom ? String(unit.baseUom) : '';
  }
  return bases;
}

/** True when `baseId` is `id` itself or already converts into it, directly or through other units. */
export const convertsInto = (units, baseId, id) => basesOf(units, baseId).has(String(id));

/** How many `toId` make one `fromId`, or null when the UOM Master has no conversion between them. */
export function standardFactor(units, fromId, toId) {
  const to = basesOf(units, toId);
  for (const [id, factor] of basesOf(units, fromId)) {
    if (to.has(id)) return Number((factor / to.get(id)).toPrecision(12));
  }
  return null;
}

/** Why "1 largest = `relation` smallest" of an item does not agree with the UOM Master, or '' when it does. */
export function relationProblem(units, largestId, smallestId, relation) {
  const largest = units.get(String(largestId));
  const smallest = units.get(String(smallestId));
  if (!largest || !smallest || largest === smallest) return '';

  const standard = standardFactor(units, largestId, smallestId);
  if (standard !== null) {
    if (standard < 1) return `${largest.symbol} is smaller than ${smallest.symbol}: select them the other way round.`;
    if (Math.abs(relation - standard) > standard * 1e-9) {
      return `UOM Relation must be ${standard}: the UOM Master has 1 ${largest.symbol} = ${standard} ${smallest.symbol}.`;
    }
    return '';
  }
  if (largest.uomType !== smallest.uomType && [largest, smallest].every((unit) => MEASURED_UOM_TYPES.includes(unit.uomType))) {
    return `${largest.symbol} (${largest.uomType}) and ${smallest.symbol} (${smallest.uomType}) cannot be converted into each other.`;
  }
  return '';
}

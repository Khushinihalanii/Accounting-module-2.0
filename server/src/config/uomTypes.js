/** Values of the UOM Type dropdown. The form, the list filter and the server check all read them from here. */
export const UOM_TYPES = ['Weight', 'Volume', 'Quantity', 'Length', 'Area', 'Packaging', 'Other'];

/**
 * Types with conversions that are the same for every item (1 KG = 1000 GM). A bag, bottle or vial holds a different
 * amount for each item, so its conversion belongs to the item: UOM Relation in the Stock Item Master.
 */
export const CONVERTIBLE_UOM_TYPES = ['Weight', 'Volume', 'Quantity', 'Length', 'Area'];

/** Physical measures: one can never be converted into another, not even for a single item. */
export const MEASURED_UOM_TYPES = ['Weight', 'Volume', 'Length', 'Area'];

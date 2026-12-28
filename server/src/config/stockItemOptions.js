/**
 * Allowed values of the Item Master dropdowns that have no master of their own.
 *
 * The client has not confirmed these lists yet, so they are empty on purpose: the form shows the dropdown as
 * "not set up yet" and the API refuses any value. Add the confirmed names here (for example 'Name A', 'Name B') and
 * the form, the list filter and the server check all start using them.
 */
export const STOCK_ITEM_OPTIONS = {
  itemType: [],
  itemClass: [],
  itemGroup: [],
};

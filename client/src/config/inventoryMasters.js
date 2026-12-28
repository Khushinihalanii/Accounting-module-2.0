export const INVENTORY_MASTERS_PATH = '/inventory/masters';

/**
 * The masters under Inventory Management > Masters Record, in menu order. `slug` is the last part of the address.
 * `hidden` masters are only left out of the sidebar for now: their pages and APIs still work and are used by the Stock Item
 * Master and GRN. Remove `hidden` to show one again.
 */
export const INVENTORY_MASTERS = [
  { key: 'items', slug: 'stock-items', label: 'Stock Item Master' },
  { key: 'warehouses', slug: 'godowns', label: 'Godown Master', hidden: true },
  { key: 'uoms', slug: 'uoms', label: 'UOM Master', hidden: true },
  { key: 'categories', slug: 'item-categories', label: 'Item Category Master', hidden: true },
].map((master) => ({ ...master, path: `${INVENTORY_MASTERS_PATH}/${master.slug}` }));

export const STOCK_ITEMS_PATH = INVENTORY_MASTERS[0].path;

export const findInventoryMaster = (slug) => INVENTORY_MASTERS.find((master) => master.slug === slug);

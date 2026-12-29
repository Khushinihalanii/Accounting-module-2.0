export const INVENTORY_MASTERS_PATH = '/inventory/masters';

/**
 * The masters under Inventory Management > Masters Record, in menu order. `slug` is the last part of the address.
 * A master with `hidden: true` is only left out of the sidebar; its page and API still work.
 */
export const INVENTORY_MASTERS = [
  { key: 'items', slug: 'stock-items', label: 'Stock Item Master' },
  { key: 'warehouses', slug: 'godowns', label: 'Godown Master' },
  { key: 'uoms', slug: 'uoms', label: 'UOM Master' },
  { key: 'categories', slug: 'item-categories', label: 'Item Category Master' },
].map((master) => ({ ...master, path: `${INVENTORY_MASTERS_PATH}/${master.slug}` }));

export const STOCK_ITEMS_PATH = INVENTORY_MASTERS[0].path;

export const findInventoryMaster = (slug) => INVENTORY_MASTERS.find((master) => master.slug === slug);

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { INVENTORY_MASTERS, STOCK_ITEMS_PATH, findInventoryMaster } from '../src/config/inventoryMasters.js';

const read = (path) => fs.readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('Inventory Management is one sidebar module and no longer a "Soon" entry', () => {
  assert.equal(read('components/layout/Sidebar.jsx').split('<InventoryManagementMenu').length - 1, 1);
  assert.ok(!read('components/layout/EnterpriseModulesMenu.jsx').includes('Inventory Management'));
});

test('Masters Record comes first and shows Stock Item, Godown, UOM and Item Category Master, then Inventory Transactions with GRN', () => {
  assert.deepEqual(
    INVENTORY_MASTERS.filter((m) => !m.hidden).map((m) => [m.label, m.path]),
    [
      ['Stock Item Master', '/inventory/masters/stock-items'],
      ['Godown Master', '/inventory/masters/godowns'],
      ['UOM Master', '/inventory/masters/uoms'],
      ['Item Category Master', '/inventory/masters/item-categories'],
    ]
  );
  const menu = read('components/layout/InventoryManagementMenu.jsx');
  assert.match(menu, /INVENTORY_MASTERS\.filter\(\(master\) => !master\.hidden\)/);
  assert.ok(menu.indexOf("label: 'Masters Record'") > 0);
  assert.ok(menu.indexOf("label: 'Masters Record'") < menu.indexOf("label: 'Inventory Transactions'"));
  assert.match(menu, /path: '\/inventory\/goods-receipts',\s+label: 'Goods Receipt Note \(GRN\)'/);
  assert.match(menu, /permission: 'inventory_management\.read'/);
  assert.match(menu, /permission: 'purchasing\.read'/);
});

test('every master has its address; an unknown one falls back to the stock items', () => {
  assert.deepEqual(
    ['godowns', 'uoms', 'item-categories'].map((slug) => findInventoryMaster(slug).key),
    ['warehouses', 'uoms', 'categories']
  );
  for (const slug of [undefined, '', 'constructor', 'items']) assert.equal(findInventoryMaster(slug), undefined);
  assert.equal(STOCK_ITEMS_PATH, '/inventory/masters/stock-items');
});

test('the Item Category and UOM Master have their own pages', () => {
  const page = read('pages/inventory/InventoryMastersPage.jsx');
  assert.match(page, /master\.key === 'categories'\) return <ItemCategoryMasterPage \/>/);
  assert.match(page, /master\.key === 'uoms'\) return <UomMasterPage \/>/);
});

test('the links open pages that have a route', () => {
  const routes = read('routes/AppRoutes.jsx');
  assert.equal(routes.split('path="inventory/masters/:master?"').length - 1, 1);
  assert.equal(routes.split('path="inventory/goods-receipts"').length - 1, 1);
});

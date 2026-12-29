import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { INVENTORY_MASTERS, STOCK_ITEMS_PATH, findInventoryMaster } from '../src/config/inventoryMasters.js';

const read = (path) => fs.readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('Inventory Management is one sidebar module and no longer a "Soon" entry', () => {
  assert.equal(read('components/layout/Sidebar.jsx').split('<InventoryManagementMenu').length - 1, 1);
  assert.ok(!read('components/layout/EnterpriseModulesMenu.jsx').includes('Inventory Management'));
});

test('Masters Record comes first and shows Stock Item, Godown and Item Category Master, then Inventory Transactions with GRN', () => {
  assert.deepEqual(
    INVENTORY_MASTERS.filter((m) => !m.hidden).map((m) => [m.label, m.path]),
    [
      ['Stock Item Master', '/inventory/masters/stock-items'],
      ['Godown Master', '/inventory/masters/godowns'],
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

test('the hidden masters keep their address; an unknown one falls back to the stock items', () => {
  assert.deepEqual(
    ['godowns', 'uoms', 'item-categories'].map((slug) => findInventoryMaster(slug).key),
    ['warehouses', 'uoms', 'categories']
  );
  for (const slug of [undefined, '', 'constructor', 'items']) assert.equal(findInventoryMaster(slug), undefined);
  assert.equal(STOCK_ITEMS_PATH, '/inventory/masters/stock-items');
});

test('the Item Category Master has its own page', () => {
  assert.match(read('pages/inventory/InventoryMastersPage.jsx'), /master\.key === 'categories'\) return <ItemCategoryMasterPage \/>/);
});

test('the links open pages that have a route', () => {
  const routes = read('routes/AppRoutes.jsx');
  assert.equal(routes.split('path="inventory/masters/:master?"').length - 1, 1);
  assert.equal(routes.split('path="inventory/goods-receipts"').length - 1, 1);
});

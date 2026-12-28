import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('Inventory Management is one sidebar module and no longer a "Soon" entry', () => {
  assert.equal(read('components/layout/Sidebar.jsx').split('<InventoryManagementMenu').length - 1, 1);
  assert.ok(!read('components/layout/EnterpriseModulesMenu.jsx').includes('Inventory Management'));
});

test('Masters Record comes first, then Inventory Transactions with GRN inside', () => {
  const menu = read('components/layout/InventoryManagementMenu.jsx');
  const jsx = menu.slice(menu.indexOf('return ('));
  assert.ok(jsx.indexOf('>Masters Record<') > 0);
  assert.ok(jsx.indexOf('>Masters Record<') < jsx.indexOf('>Inventory Transactions<'));
  assert.ok(jsx.indexOf('>Inventory Transactions<') < jsx.indexOf('transactionItems.map'));
  assert.match(menu, /path: '\/inventory\/goods-receipts',\s+label: 'Goods Receipt Note \(GRN\)'/);
  assert.match(menu, /permission: 'purchasing\.read'/);
});

test('both links open pages that have a route', () => {
  const routes = read('routes/AppRoutes.jsx');
  assert.equal(routes.split('path="inventory/masters"').length - 1, 1);
  assert.equal(routes.split('path="inventory/goods-receipts"').length - 1, 1);
});

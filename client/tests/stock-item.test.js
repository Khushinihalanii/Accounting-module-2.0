import test from 'node:test';
import assert from 'node:assert/strict';
import { canReceiveItem, itemPayload, itemToForm, selectableRecords, validateItemForm, withUnits } from '../src/utils/stockItem.js';

const valid = (extra = {}) => ({ ...itemToForm(), name: 'Layer Feed', category: 'c1', uom: 'kg', gstRate: '5', ...extra });

test('a new item starts as inventory, purchase and sales item with everything else off', () => {
  const form = itemToForm();
  assert.deepEqual([form.isInventoryItem, form.isPurchaseItem, form.isSalesItem], [true, true, true]);
  assert.deepEqual([form.expiryRequired, form.lotRequired, form.cashPurchase, form.status, form.gstRate], [false, false, false, 'active', '']);
});

test('items saved before the usage fields existed can still be received', () => {
  assert.equal(canReceiveItem({ name: 'Old' }), true);
  assert.equal(canReceiveItem({ isPurchaseItem: false }), false);
  assert.equal(canReceiveItem({ isInventoryItem: false }), false);
});

test('required fields and wrong numbers are marked', () => {
  assert.deepEqual(Object.keys(validateItemForm(itemToForm())).sort(), ['category', 'gstRate', 'name', 'uom']);
  assert.deepEqual(validateItemForm(valid()), {});
  assert.deepEqual(validateItemForm(valid({ gstRate: '0' })), {});
  assert.deepEqual(Object.keys(validateItemForm(valid({ gstRate: '101', standardPurchaseRate: '-1' }))), ['gstRate', 'standardPurchaseRate']);
});

test('the conversion needs both units and a positive relation', () => {
  const units = { uomLargest: 'bag', uomSmallest: 'kg' };
  assert.deepEqual(validateItemForm(valid({ ...units, uomRelation: '50' })), {});
  for (const uomRelation of ['', '0', '-1', 'abc']) assert.ok(validateItemForm(valid({ ...units, uomRelation })).uomRelation, uomRelation);
  assert.ok(validateItemForm(valid({ uomLargest: 'bag' })).uomSmallest);
  assert.ok(validateItemForm(valid({ uomSmallest: 'kg' })).uomLargest);
  assert.ok(validateItemForm(valid({ ...units, uomRelation: '50', uom: 'litre' })).uom);
  assert.ok(validateItemForm(valid({ uomLargest: 'kg', uomSmallest: 'kg', uomRelation: '2' })).uomRelation);
});

test('changing the units keeps the purchase and stock unit inside the conversion', () => {
  let form = withUnits(valid({ uom: 'litre' }), { uomLargest: 'bag' });
  assert.equal(form.uom, 'litre');
  form = withUnits(form, { uomSmallest: 'kg' });
  assert.equal(form.uom, '');
  assert.equal(withUnits(valid({ uom: 'litre', uomLargest: 'bag' }), { uomSmallest: 'kg' }, { keepStockUnit: true }).uom, 'litre');

  const same = withUnits({ ...form, uomRelation: '50' }, { uomSmallest: 'bag' });
  assert.equal(same.uomRelation, '1');
  assert.equal(withUnits(same, { uomSmallest: 'kg' }).uomRelation, '');
  const none = withUnits({ ...form, uomSmallest: '', uomRelation: '50', uomPurchase: 'bag' }, { uomLargest: '' });
  assert.deepEqual([none.uomRelation, none.uomPurchase], ['', '']);
});

test('the payload has numbers, null for empty choices and true or false for the flags', () => {
  const body = itemPayload(valid({ name: ' Layer Feed ', lotRequired: true }));
  assert.deepEqual(
    [body.name, body.gstRate, body.uomRelation, body.parentItem, body.uomPurchase, body.lotRequired, body.standardPurchaseRate],
    ['Layer Feed', 5, null, null, null, true, 0]
  );
  assert.equal(itemPayload(valid({ uomLargest: 'bag', uomSmallest: 'kg', uomRelation: '12.5' })).uomRelation, 12.5);
});

test('without a conversion the saved purchase unit is not sent back, so it follows the stock unit', () => {
  const form = itemToForm({ name: 'A', uom: { _id: 'kg' }, uomPurchase: { _id: 'kg' } });
  assert.equal(form.uomPurchase, '');
  assert.equal(itemPayload({ ...form, uom: 'litre' }).uomPurchase, null);
});

test('only active records can be chosen, plus the one already used', () => {
  const records = [{ _id: 'a' }, { _id: 'b', status: 'inactive' }, { _id: 'c', status: 'active' }];
  assert.deepEqual(selectableRecords(records).map((r) => r._id), ['a', 'c']);
  assert.deepEqual(selectableRecords(records, { _id: 'b' }).map((r) => r._id), ['a', 'b', 'c']);
  assert.deepEqual(selectableRecords(records, { _id: 'z', name: 'Old' }).map((r) => r._id), ['a', 'c', 'z']);
});

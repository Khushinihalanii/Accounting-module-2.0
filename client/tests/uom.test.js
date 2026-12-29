import test from 'node:test';
import assert from 'node:assert/strict';
import { withUnits } from '../src/utils/stockItem.js';
import { baseChoices, standardFactor, uomPayload, uomToForm, validateUomForm } from '../src/utils/uom.js';

const unit = (_id, uomType, baseUom = null, conversionFactor = null, status = 'active') => ({ _id, name: _id, symbol: _id, uomType, status, conversionFactor, baseUom: baseUom && { _id: baseUom } });
const UNITS = [unit('gm', 'Weight'), unit('kg', 'Weight', 'gm', 1000), unit('quintal', 'Weight', 'kg', 100), unit('ton', 'Weight', 'kg', 1000), unit('ml', 'Volume'), unit('ltr', 'Volume', 'ml', 1000), unit('bag', 'Packaging')];
const ids = (list) => list.map((u) => u._id);

test('a new unit is active, without decimals, and needs name, symbol and type', () => {
  const form = uomToForm();
  assert.deepEqual([form.status, form.allowDecimal, form.decimalPlaces], ['active', false, '']);
  assert.deepEqual(Object.keys(validateUomForm(form)).sort(), ['name', 'symbol', 'uomType']);
});

test('a base unit needs a factor above zero; decimals need a precision', () => {
  const form = { ...uomToForm(), name: 'Kilogram', symbol: 'KG', uomType: 'Weight' };
  assert.deepEqual(validateUomForm(form), {});
  for (const conversionFactor of ['', '0', '-1', 'abc']) assert.ok(validateUomForm({ ...form, baseUom: 'gm', conversionFactor }).conversionFactor, conversionFactor);
  assert.deepEqual(validateUomForm({ ...form, baseUom: 'gm', conversionFactor: '1000' }), {});
  assert.ok(validateUomForm({ ...form, allowDecimal: true }).decimalPlaces);
});

test('the payload has one value for decimals and no factor without a base unit', () => {
  const form = { ...uomToForm(), name: ' Kilogram ', symbol: 'KG', uomType: 'Weight', conversionFactor: '5', allowDecimal: true, decimalPlaces: '3' };
  const body = uomPayload(form);
  assert.deepEqual([body.name, body.baseUom, body.conversionFactor, body.decimalPlaces], ['Kilogram', null, null, 3]);
  assert.equal(uomPayload({ ...form, baseUom: 'gm' }).conversionFactor, 5);
  assert.equal(uomPayload({ ...form, allowDecimal: false }).decimalPlaces, 0);
  const saved = uomToForm({ name: 'Kilogram', symbol: 'KG', decimalPlaces: 3, baseUom: { _id: 'gm' }, conversionFactor: 1000 });
  assert.deepEqual([saved.allowDecimal, saved.decimalPlaces, saved.baseUom, saved.conversionFactor], [true, '3', 'gm', '1000']);
});

test('standard conversions follow the chain, in both directions and across a common base', () => {
  assert.equal(standardFactor(UNITS, 'kg', 'gm'), 1000);
  assert.equal(standardFactor(UNITS, 'quintal', 'gm'), 100000);
  assert.equal(standardFactor(UNITS, 'ton', 'quintal'), 10);
  assert.equal(standardFactor(UNITS, 'gm', 'kg'), 0.001);
  assert.equal(standardFactor(UNITS, 'kg', 'ltr'), null);
  assert.equal(standardFactor(UNITS, 'bag', 'kg'), null);
  assert.equal(standardFactor(UNITS, 'kg', ''), null);
  assert.equal(standardFactor([unit('a', 'Weight', 'b', 2), unit('b', 'Weight', 'a', 2), unit('c', 'Weight')], 'a', 'c'), null);
});

test('a base unit has the same type, is active and does not already convert into the unit', () => {
  assert.deepEqual(ids(baseChoices(UNITS, 'Weight')), ['gm', 'kg', 'quintal', 'ton']);
  assert.deepEqual(ids(baseChoices(UNITS, 'Weight', UNITS[1])), ['gm']);
  assert.deepEqual(ids(baseChoices(UNITS, 'Weight', UNITS[0])), []);
  assert.deepEqual(baseChoices(UNITS, ''), []);
  const off = [unit('gm', 'Weight', null, null, 'inactive'), unit('kg', 'Weight', 'gm', 1000), unit('ml', 'Volume')];
  assert.deepEqual(ids(baseChoices(off, 'Weight')), ['kg']);
  assert.deepEqual(ids(baseChoices(off, 'Weight', off[1])), ['gm']);
  assert.deepEqual(ids(baseChoices(off, 'Volume', off[1])), ['ml']);
});

test('the item form takes the relation from the UOM Master and leaves item-specific ones free', () => {
  const standardOf = (from, to) => standardFactor(UNITS, from, to);
  const empty = { uomLargest: '', uomSmallest: '', uomRelation: '', uom: '', uomPurchase: '' };
  const kg = withUnits({ ...empty, uomLargest: 'kg' }, { uomSmallest: 'gm' }, { standardOf });
  assert.equal(kg.uomRelation, '1000');
  assert.equal(withUnits(kg, { uomLargest: 'bag' }, { standardOf }).uomRelation, '');
  const bag = { ...empty, uomLargest: 'bag', uomSmallest: 'kg', uomRelation: '50' };
  assert.equal(withUnits(bag, { uomSmallest: 'gm' }, { standardOf }).uomRelation, '50');
  assert.equal(withUnits(bag, { uomSmallest: 'bag' }, { standardOf }).uomRelation, '1');
});

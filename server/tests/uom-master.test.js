import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import Branch from '../src/models/Branch.js';
import Company from '../src/models/Company.js';
import ItemCategory from '../src/models/ItemCategory.js';
import Role from '../src/models/Role.js';
import StockItem from '../src/models/StockItem.js';
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_uom_master_test?replicaSet=rs0';
const MISSING_ID = '64b000000000000000000001';

describe('UOM Master', () => {
  let n = 0;
  let seq = 0;
  let company;
  let branch;
  let base;
  let editor;
  let category;

  const newCompany = (name) =>
    Company.create({
      name: `${name} ${n}`, code: `${name.slice(0, 2).toUpperCase()}${n}`, address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal',
      pincode: '462001', financialYearFrom: new Date('2020-04-01'), booksBeginningFrom: new Date('2020-04-01'), status: 'active',
    });
  const user = async (permissions) => {
    const role = await Role.create({ name: `Role ${++seq}`, key: `uom_${seq}`, company: company._id, permissions, status: 'active' });
    const doc = await User.create({
      name: `User ${seq}`, email: `user${seq}@uom.test`, passwordHash: 'x'.repeat(60), status: 'active', roles: [role._id],
      assignedCompanies: [company._id], defaultCompany: company._id, assignedBranches: [branch._id], defaultBranch: branch._id, allBranchesAccess: false,
    });
    return generateToken(doc);
  };
  const call = (method, path, body, token = editor) => {
    const req = request(app)[method](`${base}${path}`)
      .set('Authorization', `Bearer ${token}`).set('X-Company-Id', String(company._id)).set('X-Branch-Id', String(branch._id));
    return body ? req.send(body) : req;
  };
  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const refused = (res, status, pattern, code) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    assert.match(res.body.error.message, pattern);
    if (code) assert.equal(res.body.error.code, code);
  };
  const post = (body) => call('post', '/uoms', body);
  const create = async (name, symbol, uomType, extra = {}) => ok(await post({ name, symbol, uomType, ...extra }), 201).uom;
  const update = (uom, body) => call('put', `/uoms/${uom._id}`, body);
  const count = () => UnitOfMeasurement.countDocuments({ company: company._id });
  const weights = async () => {
    const gm = await create('Gram', 'GM', 'Weight');
    const kg = await create('Kilogram', 'KG', 'Weight', { baseUom: gm._id, conversionFactor: 1000 });
    return { gm, kg };
  };
  const postItem = (name, body) => call('post', '/stock-items', { name, category: String(category._id), gstRate: 5, ...body });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    await Promise.all([User, Role].map((M) => M.syncIndexes()));
    // The live database is not guaranteed to have the unique indexes, so the checks must work without them
    await UnitOfMeasurement.createCollection();
    await UnitOfMeasurement.collection.dropIndexes();
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });
  beforeEach(async () => {
    n++;
    company = await newCompany('Uom');
    base = `/api/companies/${company._id}/inventory`;
    branch = await Branch.create({ company: company._id, name: 'Jamani', code: `JAM${n}`, status: 'active' });
    category = await ItemCategory.create({ company: company._id, name: 'Feed', code: 'C1' });
    editor = await user(['ledgers.read', 'ledgers.create', 'ledgers.update', 'ledgers.delete']);
  });

  it('a new unit gets its code from the server and is active', async () => {
    assert.equal(ok(await call('get', '/uoms/next-code')).nextCode, 'UOM-001');
    const uom = await create('  Kilo   gram ', ' kg ', 'Weight', { description: ' For feed ', decimalPlaces: '3' });
    assert.deepEqual(
      [uom.code, uom.name, uom.symbol, uom.uomType, uom.description, uom.status, uom.decimalPlaces, uom.baseUom, uom.conversionFactor],
      ['UOM-001', 'Kilo gram', 'KG', 'Weight', 'For feed', 'active', 3, null, null]
    );
    assert.equal(ok(await call('get', `/uoms/${uom._id}`)).uom.symbol, 'KG');
    assert.equal(ok(await call('get', '/uoms/next-code')).nextCode, 'UOM-002');
    assert.deepEqual(ok(await call('get', '/uoms/options')).uomTypes, ['Weight', 'Volume', 'Quantity', 'Length', 'Area', 'Packaging', 'Other']);
  });

  it('codes stay unique for simultaneous requests and cannot be reused or changed', async () => {
    const made = await Promise.all(Array.from({ length: 6 }, (_, i) => create(`Unit ${i}`, `U${i}`, 'Other')));
    assert.equal(new Set(made.map((u) => u.code)).size, 6);
    refused(await post({ name: 'Copy', symbol: 'CP', code: made[0].code.toLowerCase() }), 409, /already exists/, 'DUPLICATE_CODE');
    refused(await update(made[0], { code: 'UOM-900' }), 400, /locked/, 'CODE_IMMUTABLE');
    assert.equal(await count(), 6);
  });

  it('the same symbol or name is refused, whatever the letter case or timing', async () => {
    const { gm, kg } = await weights();
    refused(await post({ name: 'Kilo', symbol: 'kg' }), 409, /symbol "KG" already exists.*Kilogram/, 'DUPLICATE_SYMBOL');
    refused(await post({ name: ' KILOGRAM ', symbol: 'KGS' }), 409, /already exists/, 'DUPLICATE_NAME');
    refused(await update(gm, { symbol: 'Kg' }), 409, /already exists/, 'DUPLICATE_SYMBOL');
    assert.equal(ok(await update(kg, { name: 'KILOGRAM', symbol: 'KG' })).uom.name, 'KILOGRAM');

    const twice = await Promise.all(['Piece', 'Pieces'].map((name) => post({ name, symbol: 'PCS', uomType: 'Quantity' })));
    assert.deepEqual(twice.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await count(), 3);
  });

  it('refuses missing and wrong values', async () => {
    const good = { name: 'Kilogram', symbol: 'KG', uomType: 'Weight' };
    const cases = [
      [{ name: ' ' }, /name is required/], [{ symbol: '' }, /symbol is required/], [{ symbol: undefined }, /symbol is required/],
      [{ name: 'x'.repeat(51) }, /50/], [{ symbol: 'x'.repeat(21) }, /20/], [{ name: { $gt: '' } }, /must be text/],
      [{ uomType: 'Temperature' }, /not an allowed UOM Type/], [{ description: 'x'.repeat(301) }, /300/], [{ status: 'deleted' }, /Active or Inactive/],
      [{ decimalPlaces: 5 }, /0 to 4/], [{ decimalPlaces: -1 }, /0 to 4/], [{ decimalPlaces: 1.5 }, /0 to 4/], [{ decimalPlaces: 'x' }, /0 to 4/],
      [{ baseUom: 'abc', conversionFactor: 5 }, /valid Base UOM/], [{ conversionFactor: 5 }, /Select the Base UOM/],
    ];
    for (const [bad, pattern] of cases) refused(await post({ ...good, ...bad }), 400, pattern);
    refused(await post({ ...good, baseUom: MISSING_ID, conversionFactor: 5 }), 404, /not found/);
    assert.equal(await count(), 0);

    const uom = await create('Kilogram', 'KG', 'Weight');
    refused(await update(uom, { symbol: ' ' }), 400, /symbol is required/);
    for (const id of [MISSING_ID, 'abc']) {
      refused(await call('get', `/uoms/${id}`), 404, /not found/i, 'NOT_FOUND');
      refused(await call('put', `/uoms/${id}`, { name: 'X' }), 404, /not found/i, 'NOT_FOUND');
    }
  });

  it('saves the standard conversions of the brief and lists them with their base unit', async () => {
    const { gm, kg } = await weights();
    const ml = await create('Millilitre', 'ML', 'Volume');
    await create('Litre', 'LTR', 'Volume', { baseUom: ml._id, conversionFactor: '1000' });
    await create('Quintal', 'QTL', 'Weight', { baseUom: kg._id, conversionFactor: 100 });
    await create('Metric Ton', 'MT', 'Weight', { baseUom: kg._id, conversionFactor: 1000 });
    const { uoms } = ok(await call('get', '/uoms'));
    assert.deepEqual(
      uoms.filter((u) => u.baseUom).map((u) => `1 ${u.symbol} = ${u.conversionFactor} ${u.baseUom.symbol}`).sort(),
      ['1 KG = 1000 GM', '1 LTR = 1000 ML', '1 MT = 1000 KG', '1 QTL = 100 KG']
    );

    for (const conversionFactor of [0, -5, 'abc', '', null, true]) {
      refused(await post({ name: 'Tola', symbol: 'TOLA', uomType: 'Weight', baseUom: gm._id, conversionFactor }), 400, /Conversion Factor/);
    }
    // A partial change keeps the conversion; without the base unit the factor goes too
    assert.equal(ok(await update(kg, { description: 'x' })).uom.conversionFactor, 1000);
    assert.equal(ok(await update(kg, { baseUom: gm._id })).uom.conversionFactor, 1000);
    const free = ok(await update(kg, { baseUom: null })).uom;
    assert.deepEqual([free.baseUom, free.conversionFactor], [null, null]);
  });

  it('refuses conversions between different types and for packaging', async () => {
    const { gm, kg } = await weights();
    const untyped = await UnitOfMeasurement.create({ company: company._id, name: 'Old', symbol: 'OLD', code: 'X1' });
    refused(await post({ name: 'Litre', symbol: 'LTR', uomType: 'Volume', baseUom: gm._id, conversionFactor: 1000 }), 400, /Volume cannot be converted into Gram/, 'UOM_TYPE_MISMATCH');
    refused(await post({ name: 'Ton', symbol: 'MT', uomType: 'Weight', baseUom: String(untyped._id), conversionFactor: 5 }), 400, /no UOM Type set/, 'UOM_TYPE_MISMATCH');
    refused(await post({ name: 'Ton', symbol: 'MT', baseUom: kg._id, conversionFactor: 5 }), 400, /Select the UOM Type/);
    const box = await create('Box', 'BOX', 'Packaging');
    for (const [name, uomType, baseUom] of [['Bag', 'Packaging', box._id], ['Bottle', 'Packaging', box._id], ['Bag', 'Packaging', kg._id], ['Misc', 'Other', gm._id]]) {
      refused(await post({ name, symbol: name, uomType, baseUom, conversionFactor: 50 }), 400, /Stock Item Master/, 'UOM_NOT_CONVERTIBLE');
    }
    // The type cannot be changed away from under a conversion
    refused(await update(kg, { uomType: 'Volume' }), 400, /cannot be converted/, 'UOM_TYPE_MISMATCH');
    refused(await update(gm, { uomType: 'Volume' }), 409, /Kilogram \(KG\) converts into this unit/, 'UOM_TYPE_IN_USE');
    refused(await update(gm, { uomType: '' }), 409, /converts into this unit/, 'UOM_TYPE_IN_USE');
  });

  it('refuses circular conversions, also when two are saved at the same moment', async () => {
    const { gm, kg } = await weights();
    const quintal = await create('Quintal', 'QTL', 'Weight', { baseUom: kg._id, conversionFactor: 100 });
    for (const baseUom of [gm._id, kg._id, quintal._id]) refused(await update(gm, { baseUom, conversionFactor: 2 }), 400, /circle/, 'UOM_LOOP');
    refused(await update(kg, { baseUom: quintal._id, conversionFactor: 0.01 }), 400, /circle/, 'UOM_LOOP');

    const a = await create('A', 'A', 'Length');
    const b = await create('B', 'B', 'Length');
    const both = await Promise.all([update(a, { baseUom: b._id, conversionFactor: 2 }), update(b, { baseUom: a._id, conversionFactor: 2 })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  });

  it('a base unit must be active and of the same company, but an old link stays', async () => {
    const { gm, kg } = await weights();
    ok(await update(gm, { status: 'inactive' }));
    refused(await post({ name: 'Ton', symbol: 'MT', uomType: 'Weight', baseUom: gm._id, conversionFactor: 5 }), 400, /inactive/, 'REFERENCE_INACTIVE');
    const kept = ok(await update(kg, { name: 'Kilo', uomType: 'Weight', baseUom: gm._id, conversionFactor: 1000 })).uom;
    assert.deepEqual([kept.name, kept.baseUom.symbol, kept.baseUom.status], ['Kilo', 'GM', 'inactive']);

    const foreign = await UnitOfMeasurement.create({ company: (await newCompany('Foreign'))._id, name: 'Foreign', symbol: 'FR', code: 'X1', uomType: 'Weight' });
    refused(await update(kg, { baseUom: String(foreign._id) }), 404, /not found in this company/);
    refused(await call('get', `/uoms/${foreign._id}`), 404, /not found/i);
    refused(await update(foreign, { name: 'Taken' }), 404, /not found/i);
    refused(await call('delete', `/uoms/${foreign._id}`), 404, /not found/i);
    // The same symbol in another company is not a duplicate
    await create('Foreign', 'FR', 'Other');
  });

  it('the list searches, filters and gives pages; without a page every unit is returned', async () => {
    await weights();
    for (let i = 1; i <= 20; i++) await create(`Pack (${i})`, `PK${i}`, 'Packaging');
    await create('Litre', 'LTR', 'Volume', { status: 'inactive' });
    await UnitOfMeasurement.collection.insertOne({ company: company._id, name: 'Old', symbol: 'OLD', code: '', status: 'active', createdAt: new Date(0) });

    const list = async (query) => ok(await call('get', `/uoms${query}`));
    const symbols = async (query) => (await list(query)).uoms.map((u) => u.symbol);
    const second = await list('?page=2&limit=20');
    assert.deepEqual([second.uoms.length, second.pagination], [4, { page: 2, limit: 20, total: 24, totalPages: 2 }]);
    assert.equal((await list('?page=9')).pagination.page, 2);
    const all = await list('');
    assert.deepEqual([all.uoms.length, all.pagination], [24, undefined]);

    assert.deepEqual(await symbols('?page=1&search=uom-002'), ['KG']);
    assert.deepEqual(await symbols('?page=1&search=kilo'), ['KG']);
    assert.deepEqual(await symbols('?page=1&search=ltr'), ['LTR']);
    assert.deepEqual(await symbols('?page=1&search=(7)'), ['PK7']);
    assert.deepEqual(await symbols('?page=1&search=.*'), []);
    assert.deepEqual(await symbols('?page=1&uomType=Weight'), ['KG', 'GM']);
    assert.deepEqual(await symbols('?page=1&uomType=none'), ['OLD']);
    assert.deepEqual(await symbols('?page=1&status=inactive'), ['LTR']);
    assert.deepEqual(await symbols('?page=1&status=active&uomType=Volume'), []);
  });

  it('stock items: a standard conversion is taken over, an item-specific one is free', async () => {
    const { gm, kg } = await weights();
    const bag = await create('Bag', 'BAG', 'Packaging');
    const ltr = await create('Litre', 'LTR', 'Volume');
    const old = await UnitOfMeasurement.create({ company: company._id, name: 'Old', symbol: 'OLD', code: 'X1' });
    const pair = (largest, smallest, uomRelation) => ({ uomLargest: String(largest._id), uomSmallest: String(smallest._id), uom: String(smallest._id), uomRelation });

    const feed = ok(await postItem('Feed 50', pair(bag, kg, 50)), 201).item;
    assert.deepEqual([feed.uomLargest.symbol, feed.uomSmallest.symbol, feed.uomRelation], ['BAG', 'KG', 50]);
    ok(await postItem('Feed 25', pair(bag, kg, 25)), 201);
    ok(await postItem('Mineral', pair(kg, gm, 1000)), 201);
    ok(await postItem('Untyped', pair(old, kg, 7)), 201);
    refused(await postItem('Wrong', pair(kg, gm, 500)), 400, /must be 1000/, 'UOM_RELATION_MISMATCH');
    refused(await postItem('Wrong', pair(gm, kg, 0.001)), 400, /other way round/, 'UOM_RELATION_MISMATCH');
    refused(await postItem('Wrong', pair(ltr, kg, 1)), 400, /LTR \(Volume\) and KG \(Weight\)/, 'UOM_RELATION_MISMATCH');
    assert.equal(await StockItem.countDocuments({ company: company._id }), 4);
  });

  it('a changed conversion cannot contradict items, and older items stay editable', async () => {
    const gm = await create('Gram', 'GM', 'Weight');
    const kg = await create('Kilogram', 'KG', 'Weight');
    const units = { uomLargest: kg._id, uomSmallest: gm._id, uom: gm._id };
    const { item } = ok(await postItem('Mineral', { ...units, uomRelation: 900 }), 201);
    refused(await update(kg, { baseUom: gm._id, conversionFactor: 1000 }), 409, /Mineral.*Relation 900/, 'UOM_CONVERSION_IN_USE');
    assert.equal((await UnitOfMeasurement.findById(kg._id)).baseUom, null);

    // Such a record from before this rule can be saved again as long as its units are not touched
    await UnitOfMeasurement.updateOne({ _id: kg._id }, { baseUom: gm._id, conversionFactor: 1000 });
    const again = { ...units, uomRelation: 900, partNo: 'M1' };
    assert.equal(ok(await call('put', `/stock-items/${item._id}`, again)).item.partNo, 'M1');
    refused(await call('put', `/stock-items/${item._id}`, { uomRelation: 800 }), 400, /must be 1000/);
    assert.equal(ok(await call('put', `/stock-items/${item._id}`, { uomRelation: 1000 })).item.uomRelation, 1000);
    ok(await update(kg, { conversionFactor: 1000, name: 'Kilo' }));
    refused(await update(kg, { conversionFactor: 1001 }), 409, /Mineral/, 'UOM_CONVERSION_IN_USE');
  });

  it('stock items keep an inactive unit, new items cannot use it, and a used unit is not deleted', async () => {
    const { gm, kg } = await weights();
    const { item } = ok(await postItem('Feed', { uom: kg._id }), 201);
    ok(await update(kg, { status: 'inactive' }));
    refused(await postItem('Feed 2', { uom: kg._id }), 400, /inactive/, 'REFERENCE_INACTIVE');
    assert.equal(ok(await call('put', `/stock-items/${item._id}`, { uom: kg._id, partNo: 'F' })).item.uom.symbol, 'KG');
    assert.deepEqual(ok(await call('get', '/uoms?status=active')).uoms.map((u) => u.symbol), ['GM']);

    refused(await call('delete', `/uoms/${kg._id}`), 409, /stock items/, 'MASTER_IN_USE');
    refused(await call('delete', `/uoms/${gm._id}`), 409, /base UOM/, 'MASTER_IN_USE');
    const free = await create('Free', 'FREE', 'Other');
    ok(await call('delete', `/uoms/${free._id}`));
    assert.equal(await count(), 2);
  });

  it('units saved before this screen keep working', async () => {
    const { insertedId: _id } = await UnitOfMeasurement.collection.insertOne({ company: company._id, name: 'Kilograms', symbol: 'KGS', code: 'KG-OLD', decimalPlaces: 2, status: 'active' });
    const { insertedId: twin } = await UnitOfMeasurement.collection.insertOne({ company: company._id, name: 'Kilograms', symbol: 'KGS', code: '', decimalPlaces: 0, status: 'active' });
    const saved = ok(await update({ _id }, { name: 'Kilograms', symbol: 'KGS', uomType: 'Weight', baseUom: null, conversionFactor: null, decimalPlaces: 2 })).uom;
    assert.deepEqual([saved.code, saved.uomType, saved.decimalPlaces], ['KG-OLD', 'Weight', 2]);
    assert.equal(ok(await call('patch', `/uoms/${twin}`, { status: 'inactive' })).uom.status, 'inactive');
    ok(await postItem('Feed', { uom: String(_id) }), 201);
    // The body of the old screen
    assert.equal(ok(await post({ name: 'Kilo', symbol: 'KG', decimalPlaces: 2 }), 201).uom.uomType, '');
  });

  it('the default units of the voucher forms do not take a code that is in use', async () => {
    const mine = await create('Kilogram', 'KG', 'Weight');
    ok(await call('get', '/masters'));
    ok(await call('get', '/masters'));
    const uoms = await UnitOfMeasurement.find({ company: company._id }).lean();
    assert.equal(uoms.length, 6);
    assert.equal(new Set(uoms.map((u) => u.code)).size, 6);
    assert.equal(uoms.find((u) => u.symbol === 'KG').code, mine.code);
    assert.equal(uoms.find((u) => u.symbol === 'KGS').uomType, 'Weight');
  });

  it('needs the right permission for each action', async () => {
    const uom = await create('Kilogram', 'KG', 'Weight');
    const path = `/uoms/${uom._id}`;
    const reader = await user(['inventory_management.read']);
    for (const url of ['/uoms?page=1', '/uoms/options', path]) ok(await call('get', url, null, reader));
    assert.equal((await call('post', '/uoms', { name: 'X', symbol: 'X' }, reader)).status, 403);
    assert.equal((await call('put', path, { name: 'X' }, reader)).status, 403);
    assert.equal((await call('delete', path, null, reader)).status, 403);
    assert.equal((await call('get', path, null, await user(['vouchers.read']))).status, 403);

    const keeper = await user(['inventory_management.read', 'inventory_management.create', 'inventory_management.update', 'inventory_management.delete']);
    const made = ok(await call('post', '/uoms', { name: 'Gram', symbol: 'GM', uomType: 'Weight' }, keeper), 201).uom;
    ok(await call('put', `/uoms/${made._id}`, { status: 'inactive' }, keeper));
    ok(await call('delete', `/uoms/${made._id}`, null, keeper));
  });
});

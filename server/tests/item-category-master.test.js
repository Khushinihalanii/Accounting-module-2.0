import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import Branch from '../src/models/Branch.js';
import Company from '../src/models/Company.js';
import Customer from '../src/models/Customer.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import ItemCategory from '../src/models/ItemCategory.js';
import Role from '../src/models/Role.js';
import StockItem from '../src/models/StockItem.js';
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import User from '../src/models/User.js';
import Vendor from '../src/models/Vendor.js';
import Voucher from '../src/models/Voucher.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_item_category_master_test?replicaSet=rs0';
const MISSING_ID = '64b000000000000000000001';

describe('Item Category Master', () => {
  let n = 0;
  let seq = 0;
  let company;
  let branch;
  let base;
  let editor;

  const newCompany = (name) =>
    Company.create({
      name: `${name} ${n}`, code: `${name.slice(0, 2).toUpperCase()}${n}`, address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal',
      pincode: '462001', financialYearFrom: new Date('2020-04-01'), booksBeginningFrom: new Date('2020-04-01'), status: 'active',
    });
  const user = async (permissions) => {
    const role = await Role.create({ name: `Role ${++seq}`, key: `icat_${seq}`, company: company._id, permissions, status: 'active' });
    const doc = await User.create({
      name: `User ${seq}`, email: `user${seq}@icat.test`, passwordHash: 'x'.repeat(60), status: 'active', roles: [role._id],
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
  const create = async (name, extra = {}) => ok(await call('post', '/categories', { name, ...extra }), 201).category;
  const update = (category, body) => call('put', `/categories/${category._id}`, body);
  const count = () => ItemCategory.countDocuments({ company: company._id });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    await Promise.all([User, Role].map((M) => M.syncIndexes()));
    // The live database is not guaranteed to have the unique indexes, so the checks must work without them
    await ItemCategory.createCollection();
    await ItemCategory.collection.dropIndexes();
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });
  beforeEach(async () => {
    n++;
    company = await newCompany('Category');
    base = `/api/companies/${company._id}/inventory`;
    branch = await Branch.create({ company: company._id, name: 'Jamani', code: `JAM${n}`, status: 'active' });
    editor = await user(['ledgers.read', 'ledgers.create', 'ledgers.update', 'ledgers.delete']);
  });

  it('a new category gets its code from the server and is active', async () => {
    assert.equal(ok(await call('get', '/categories/next-code')).nextCode, 'ICAT-001');
    const category = await create('  Poultry   Feed ', { description: ' Layer and broiler ' });
    assert.deepEqual(
      [category.code, category.name, category.description, category.status, category.parent],
      ['ICAT-001', 'Poultry Feed', 'Layer and broiler', 'active', null]
    );
    const { category: read } = ok(await call('get', `/categories/${category._id}`));
    assert.equal(read.name, 'Poultry Feed');
    assert.equal(ok(await call('get', '/categories/next-code')).nextCode, 'ICAT-002');
  });

  it('codes stay unique for simultaneous requests and cannot be reused or changed', async () => {
    const made = await Promise.all(Array.from({ length: 6 }, (_, i) => create(`Category ${i}`)));
    assert.equal(new Set(made.map((c) => c.code)).size, 6);
    refused(await call('post', '/categories', { name: 'Copy', code: made[0].code.toLowerCase() }), 409, /already exists/, 'DUPLICATE_CODE');
    refused(await update(made[0], { code: 'ICAT-900' }), 400, /locked/, 'CODE_IMMUTABLE');
    assert.equal(await count(), 6);
  });

  it('the same name is refused, whatever the letter case, spaces or timing', async () => {
    const feed = await create('Poultry Feed');
    const medicine = await create('Medicine (Oral)');
    refused(await call('post', '/categories', { name: ' poultry  FEED ' }), 409, /already exists/, 'DUPLICATE_NAME');
    refused(await update(feed, { name: 'medicine (oral)' }), 409, /already exists/, 'DUPLICATE_NAME');
    // Its own name in another letter case is not a duplicate
    assert.equal(ok(await update(medicine, { name: 'MEDICINE (Oral)' })).category.name, 'MEDICINE (Oral)');

    const twice = await Promise.all([1, 2].map(() => call('post', '/categories', { name: 'Bedding' })));
    assert.deepEqual(twice.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await count(), 3);
  });

  it('refuses missing and wrong basic values', async () => {
    const post = (body) => call('post', '/categories', body);
    refused(await post({ name: '   ' }), 400, /name is required/i);
    refused(await post({}), 400, /name is required/i);
    refused(await post({ name: 'x'.repeat(101) }), 400, /100/);
    refused(await post({ name: { $gt: '' } }), 400, /must be text/);
    refused(await post({ name: 'A', status: 'deleted' }), 400, /Active or Inactive/);
    refused(await post({ name: 'A', description: 'x'.repeat(301) }), 400, /300/);
    refused(await post({ name: 'A', parent: 'abc' }), 400, /valid Parent Category/);
    refused(await post({ name: 'A', parent: MISSING_ID }), 404, /not found/);
    assert.equal(await count(), 0);

    const category = await create('Feed');
    refused(await update(category, { name: ' ' }), 400, /name is required/i);
    for (const id of [MISSING_ID, 'abc']) refused(await call('get', `/categories/${id}`), 404, /not found/i, 'NOT_FOUND');
  });

  it('the grand parent always follows the parent', async () => {
    const poultry = await create('Poultry');
    const cattle = await create('Cattle');
    const feed = await create('Feed', { parent: poultry._id });
    const layer = await create('Layer Feed', { parent: feed._id });
    assert.deepEqual([layer.parent.code, layer.parent.name, layer.parent.parent.code, layer.parent.parent.name], [feed.code, 'Feed', poultry.code, 'Poultry']);

    // Moving the parent moves the grand parent of its sub-categories; nothing is stored twice
    ok(await update(feed, { parent: cattle._id }));
    assert.equal(ok(await call('get', `/categories/${layer._id}`)).category.parent.parent.name, 'Cattle');
    const stored = await ItemCategory.findById(layer._id).lean();
    assert.equal(String(stored.parent), feed._id);
    assert.equal('grandParent' in stored, false);

    const top = ok(await update(layer, { parent: null })).category;
    assert.equal(top.parent, null);
  });

  it('refuses a category as its own parent, circular chains and a fourth level', async () => {
    const a = await create('A');
    const b = await create('B', { parent: a._id });
    const c = await create('C', { parent: b._id });
    refused(await update(a, { parent: a._id }), 400, /itself/, 'CATEGORY_LOOP');
    refused(await update(a, { parent: b._id }), 400, /sub-categories/, 'CATEGORY_LOOP');
    refused(await update(a, { parent: c._id }), 400, /sub-categories/, 'CATEGORY_LOOP');
    refused(await call('post', '/categories', { name: 'D', parent: c._id }), 400, /3 levels/, 'CATEGORY_TOO_DEEP');

    // The sub-categories count too when a category is moved
    const root = await create('Root');
    refused(await update(a, { parent: root._id }), 400, /3 levels/, 'CATEGORY_TOO_DEEP');
    ok(await update(b, { parent: root._id }));

    // Two simultaneous moves cannot make a circle
    const x = await create('X');
    const y = await create('Y');
    const both = await Promise.all([update(x, { parent: y._id }), update(y, { parent: x._id })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  });

  it('a parent must be active and of the same company, but an old link stays', async () => {
    const feed = await create('Feed');
    const layer = await create('Layer', { parent: feed._id });
    const other = await create('Other');
    ok(await update(feed, { status: 'inactive' }));
    refused(await call('post', '/categories', { name: 'New', parent: feed._id }), 400, /inactive/, 'REFERENCE_INACTIVE');
    refused(await update(other, { parent: feed._id }), 400, /inactive/, 'REFERENCE_INACTIVE');
    const kept = ok(await update(layer, { name: 'Layer Feed', parent: feed._id })).category;
    assert.deepEqual([kept.name, kept.status, kept.parent.name, kept.parent.status], ['Layer Feed', 'active', 'Feed', 'inactive']);

    const foreign = await ItemCategory.create({ company: (await newCompany('Foreign'))._id, name: 'Foreign', code: 'X1' });
    refused(await call('post', '/categories', { name: 'New', parent: String(foreign._id) }), 404, /not found in this company/);
    refused(await call('get', `/categories/${foreign._id}`), 404, /not found/i);
    refused(await update(foreign, { name: 'Taken' }), 404, /not found/i);
    refused(await call('delete', `/categories/${foreign._id}`), 404, /not found/i);
    assert.equal((await ItemCategory.findById(foreign._id)).name, 'Foreign');
  });

  it('the list searches, filters and gives pages; without a page every category is returned', async () => {
    const feed = await create('Feed (All)');
    for (let i = 1; i <= 21; i++) await create(`Mix ${i}`, { parent: feed._id });
    await create('Medicine', { status: 'inactive' });

    const list = async (query) => ok(await call('get', `/categories${query}`));
    const names = async (query) => (await list(query)).categories.map((c) => c.name);
    const second = await list('?page=2&limit=20');
    assert.deepEqual([second.categories.length, second.pagination], [3, { page: 2, limit: 20, total: 23, totalPages: 2 }]);
    assert.equal((await list('?page=9')).pagination.page, 2);
    const all = await list('');
    assert.deepEqual([all.categories.length, all.pagination], [23, undefined]);
    assert.equal(all.categories.find((c) => c.name === 'Mix 5').parent.name, 'Feed (All)');

    assert.deepEqual(await names('?page=1&search=feed%20(all)'), ['Feed (All)']);
    assert.deepEqual(await names('?page=1&search=icat-003'), ['Mix 2']);
    assert.deepEqual(await names('?page=1&search=.*'), []);
    assert.deepEqual(await names('?page=1&status=inactive'), ['Medicine']);
    assert.equal((await list(`?page=1&parent=${feed._id}`)).pagination.total, 21);
    assert.deepEqual(await names('?page=1&parent=none'), ['Medicine', 'Feed (All)']);
    assert.deepEqual(await names(`?page=1&parent=${feed._id}&search=mix%2021`), ['Mix 21']);
    refused(await call('get', '/categories?parent=abc'), 400, /parent category filter/);
  });

  it('stock items keep an inactive category, new items cannot use it', async () => {
    const kg = await UnitOfMeasurement.create({ company: company._id, name: 'Kilograms', symbol: 'KGS', code: 'U1' });
    const feed = await create('Feed');
    const post = (name) => call('post', '/stock-items', { name, category: feed._id, uom: String(kg._id), gstRate: 5 });
    const { item } = ok(await post('Layer Feed'), 201);
    assert.equal(item.category._id, feed._id);

    ok(await update(feed, { status: 'inactive' }));
    refused(await post('Broiler Feed'), 400, /inactive/, 'REFERENCE_INACTIVE');
    assert.equal(ok(await call('get', `/stock-items/${item._id}`)).item.category.name, 'Feed');
    assert.equal(ok(await call('put', `/stock-items/${item._id}`, { category: feed._id, partNo: 'LF' })).item.category.name, 'Feed');
    const choices = ok(await call('get', '/categories?status=active')).categories;
    assert.equal(choices.length, 0);

    ok(await update(feed, { status: 'active' }));
    ok(await post('Broiler Feed'), 201);
  });

  it('a category in use is not deleted', async () => {
    const id = async (name) => new mongoose.Types.ObjectId((await create(name))._id);
    const inUse = async (category, pattern) => refused(await call('delete', `/categories/${category}`), 409, pattern, 'MASTER_IN_USE');

    const parent = await id('Parent');
    const child = await create('Child', { parent: String(parent) });
    await inUse(parent, /parent.*inactive/);
    const cases = [
      [StockItem, 'stock items', (c) => ({ company: company._id, name: 'I', code: 'I1', category: c })],
      [InventoryVoucher, 'inventory vouchers', (c) => ({ company: company._id, items: [{ itemCategory: c }] })],
      [Voucher, 'accounting vouchers', (c) => ({ company: company._id, inventoryItems: [{ itemCategory: c }] })],
      [Vendor, 'supplier profiles', (c) => ({ companyId: company._id, vendorCode: `V${n}`, mappedStockCategoryIds: [c] })],
      [Customer, 'buyer profiles', (c) => ({ companyId: company._id, customerCode: `C${n}`, mappedStockCategoryIds: [c] })],
    ];
    for (const [Model, label, doc] of cases) {
      const category = await id(`Used in ${label}`);
      const { insertedId } = await Model.collection.insertOne(doc(category));
      await inUse(category, new RegExp(label));
      await Model.collection.deleteOne({ _id: insertedId });
      ok(await call('delete', `/categories/${category}`));
    }
    ok(await call('delete', `/categories/${child._id}`));
    ok(await call('delete', `/categories/${parent}`));
    assert.equal(await count(), 0);
  });

  it('categories saved before this screen keep working, also when they are deeper than three levels', async () => {
    const old = async (name, code, parent = null) => (await ItemCategory.create({ company: company._id, name, code, parent }))._id;
    const one = await old('Footwear & Shoes', 'CAT-FOOT');
    const two = await old('Two', '', one);
    const three = await old('Three', 'CAT-3', two);
    const four = await old('Four', 'CAT-4', three);
    const saved = ok(await update({ _id: four }, { name: 'Four B', parent: String(three), status: 'inactive' })).category;
    assert.deepEqual([saved.name, saved.code, saved.parent.name, saved.parent.parent.name], ['Four B', 'CAT-4', 'Three', 'Two']);
    assert.equal(ok(await call('patch', `/categories/${one}`, { status: 'inactive' })).category.code, 'CAT-FOOT');
    assert.equal(ok(await update({ _id: two }, { description: 'x' })).category.name, 'Two');
  });

  it('needs the right permission for each action', async () => {
    const category = await create('Feed');
    const path = `/categories/${category._id}`;
    const reader = await user(['inventory_management.read']);
    ok(await call('get', '/categories?page=1', null, reader));
    ok(await call('get', path, null, reader));
    assert.equal((await call('post', '/categories', { name: 'X' }, reader)).status, 403);
    assert.equal((await call('put', path, { name: 'X' }, reader)).status, 403);
    assert.equal((await call('delete', path, null, reader)).status, 403);
    assert.equal((await call('get', path, null, await user(['vouchers.read']))).status, 403);

    const keeper = await user(['inventory_management.read', 'inventory_management.create', 'inventory_management.update', 'inventory_management.delete']);
    const made = ok(await call('post', '/categories', { name: 'Medicine' }, keeper), 201).category;
    ok(await call('put', `/categories/${made._id}`, { status: 'inactive' }, keeper));
    ok(await call('delete', `/categories/${made._id}`, null, keeper));
  });
});

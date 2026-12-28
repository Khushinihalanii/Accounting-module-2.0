import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import { STOCK_ITEM_OPTIONS } from '../src/config/stockItemOptions.js';
import Branch from '../src/models/Branch.js';
import Company from '../src/models/Company.js';
import Customer from '../src/models/Customer.js';
import ItemCategory from '../src/models/ItemCategory.js';
import Role from '../src/models/Role.js';
import StockItem from '../src/models/StockItem.js';
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import User from '../src/models/User.js';
import Vendor from '../src/models/Vendor.js';
import Warehouse from '../src/models/Warehouse.js';
import { assertStockMasters } from '../src/services/stockBalanceService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_stock_item_master_test?replicaSet=rs0';
const MISSING_ID = '64b000000000000000000001';

describe('Item Master', () => {
  let n = 0;
  let seq = 0;
  let company;
  let branch;
  let base;
  let editor;
  let category;
  let bag;
  let kg;
  let litre;
  let godown;

  const user = async (permissions) => {
    const role = await Role.create({ name: `Role ${++seq}`, key: `itm_${seq}`, company: company._id, permissions, status: 'active' });
    const doc = await User.create({
      name: `User ${seq}`, email: `user${seq}@itm.test`, passwordHash: 'x'.repeat(60), status: 'active', roles: [role._id],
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
  const form = (extra = {}) => ({ name: 'Layer Feed', category: String(category._id), uom: String(kg._id), gstRate: 5, ...extra });
  const create = async (extra) => ok(await call('post', '/stock-items', form(extra)), 201).item;
  const converted = () => ({ uomLargest: String(bag._id), uomSmallest: String(kg._id), uomRelation: 50, uomPurchase: String(bag._id) });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    await Promise.all([StockItem, User, Role].map((M) => M.syncIndexes()));
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });
  beforeEach(async () => {
    n++;
    company = await Company.create({
      name: `Item Co ${n}`, code: `IT${n}`, address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001',
      financialYearFrom: new Date('2020-04-01'), booksBeginningFrom: new Date('2020-04-01'), status: 'active',
    });
    base = `/api/companies/${company._id}/inventory`;
    branch = await Branch.create({ company: company._id, name: 'Jamani', code: `JAM${n}`, status: 'active' });
    category = await ItemCategory.create({ company: company._id, name: 'Feed', code: 'ICAT-1' });
    [bag, kg, litre] = await UnitOfMeasurement.create([
      { company: company._id, name: 'Bags', symbol: 'BAG', code: 'U1' },
      { company: company._id, name: 'Kilograms', symbol: 'KGS', code: 'U2', decimalPlaces: 2 },
      { company: company._id, name: 'Litres', symbol: 'LTR', code: 'U3' },
    ], { ordered: true });
    godown = await Warehouse.create({ company: company._id, branch: null, name: 'Central', code: 'WH-1' });
    editor = await user(['ledgers.read', 'ledgers.create', 'ledgers.update', 'ledgers.delete']);
  });
  afterEach(() => Object.values(STOCK_ITEM_OPTIONS).forEach((list) => list.splice(0)));

  it('saves and returns every field of the form', async () => {
    STOCK_ITEM_OPTIONS.itemGroup.push('Test Group');
    const parent = await create({ name: 'Feeds' });
    const item = await create({
      ...converted(), partNo: ' LF-50 ', specification: 'Crumble\nProtein 18%', parentItem: parent._id, itemGroup: 'Test Group', hsnCode: '2309',
      isSalesItem: false, expiryRequired: true, lotRequired: true, nature: true, visualInspection: true, qualityInspection: true,
      weighment: true, cashPurchase: true, defaultWarehouse: String(godown._id), standardPurchaseRate: 32.5, standardSellingRate: 40, status: 'inactive',
    });
    const { item: read, isUsed } = ok(await call('get', `/stock-items/${item._id}`));
    assert.deepEqual(
      [read.code, read.partNo, read.specification, read.parentItem.name, read.itemGroup, read.hsnCode, read.status],
      ['ITM-002', 'LF-50', 'Crumble\nProtein 18%', 'Feeds', 'Test Group', '2309', 'inactive']
    );
    assert.deepEqual([read.uomLargest.symbol, read.uomSmallest.symbol, read.uomPurchase.symbol, read.uom.symbol, read.uomRelation], ['BAG', 'KGS', 'BAG', 'KGS', 50]);
    assert.deepEqual([read.category.name, read.defaultWarehouse.name, read.gstRate, read.standardPurchaseRate, read.standardSellingRate], ['Feed', 'Central', 5, 32.5, 40]);
    assert.deepEqual([read.isInventoryItem, read.isPurchaseItem, read.isSalesItem], [true, true, false]);
    for (const flag of ['expiryRequired', 'lotRequired', 'nature', 'visualInspection', 'qualityInspection', 'weighment', 'cashPurchase']) {
      assert.equal(read[flag], true, flag);
    }
    assert.equal(isUsed, false);
  });

  it('item codes are given by the server, unique and cannot be changed', async () => {
    const items = await Promise.all(Array.from({ length: 5 }, (_, i) => create({ name: `Item ${i}` })));
    assert.equal(new Set(items.map((i) => i.code)).size, 5);
    refused(await call('post', '/stock-items', form({ name: 'Copy', code: items[0].code.toLowerCase() })), 409, /already exists/, 'DUPLICATE_CODE');
    const change = await call('put', `/stock-items/${items[0]._id}`, { code: 'ITM-999' });
    assert.ok(change.status >= 400, 'code is locked');
    refused(await call('post', '/stock-items', form({ name: ' item  0 ' })), 409, /./);
    assert.equal(await StockItem.countDocuments({ company: company._id }), 5);
  });

  it('refuses missing and wrong basic values', async () => {
    const post = (extra) => call('post', '/stock-items', form(extra));
    refused(await post({ name: '  ' }), 400, /name is required/i);
    refused(await post({ name: 'x'.repeat(151) }), 400, /150/);
    refused(await post({ category: '' }), 400, /Category is required/);
    refused(await post({ uom: null }), 400, /UOM Stock is required/);
    refused(await post({ gstRate: 101 }), 400, /100/);
    refused(await post({ gstRate: -1 }), 400, /negative/);
    refused(await post({ standardPurchaseRate: 'abc' }), 400, /Purchase rate/);
    refused(await post({ lotRequired: 'Yes' }), 400, /Yes or No/);
    refused(await post({ status: 'deleted' }), 400, /Active or Inactive/);
    refused(await post({ name: { $gt: '' } }), 400, /must be text/);
    refused(await post({ itemType: 'Made up' }), 400, /not an allowed Item Type/, 'OPTION_NOT_ALLOWED');
    assert.equal(await StockItem.countDocuments({ company: company._id }), 0);
  });

  it('category and units come from the active masters of the same company', async () => {
    const other = await Company.create({
      name: `Other Co ${n}`, code: `OT${n}`, address: 'Indore', country: 'India', state: 'Madhya Pradesh', city: 'Indore', pincode: '452001',
      financialYearFrom: new Date('2020-04-01'), booksBeginningFrom: new Date('2020-04-01'), status: 'active',
    });
    const foreign = await ItemCategory.create({ company: other._id, name: 'Foreign', code: 'X1' });
    const foreignUnit = await UnitOfMeasurement.create({ company: other._id, name: 'Foreign', symbol: 'FRN', code: 'X1' });
    refused(await call('post', '/stock-items', form({ category: String(foreign._id) })), 404, /Category was not found/);
    refused(await call('post', '/stock-items', form({ uom: String(foreignUnit._id) })), 404, /UOM Stock was not found/);
    refused(await call('post', '/stock-items', form({ category: 'abc' })), 400, /valid Category/);
    refused(await call('post', '/stock-items', form({ category: MISSING_ID })), 404, /not found/);

    const item = await create();
    await ItemCategory.updateOne({ _id: category._id }, { status: 'inactive' });
    refused(await call('post', '/stock-items', form({ name: 'New' })), 400, /inactive/, 'REFERENCE_INACTIVE');
    ok(await call('put', `/stock-items/${item._id}`, form({ name: 'Layer Feed 2' })));
  });

  it('the UOM relation is a positive number between the largest and the smallest unit', async () => {
    const post = (extra) => call('post', '/stock-items', form({ ...converted(), ...extra }));
    for (const uomRelation of [0, -5, 'abc', '', null, true]) refused(await post({ uomRelation }), 400, /UOM Relation/);
    refused(await post({ uomSmallest: null }), 400, /both/);
    refused(await post({ uomPurchase: String(litre._id) }), 400, /UOM Purchase must be/);
    refused(await post({ uom: String(litre._id) }), 400, /UOM Stock must be/);
    refused(await post({ uomSmallest: String(bag._id), uom: String(bag._id), uomRelation: 2 }), 400, /must be 1/);
    refused(await call('post', '/stock-items', form({ uomRelation: 10 })), 400, /largest and a smallest/);
    refused(await call('post', '/stock-items', form({ uomPurchase: String(bag._id) })), 400, /another unit/);

    const item = await create({ ...converted(), uomRelation: '12.5' });
    assert.equal(item.uomRelation, 12.5);
    const cleared = ok(await call('put', `/stock-items/${item._id}`, { uomLargest: null, uomSmallest: null, uomRelation: null, uomPurchase: null })).item;
    assert.deepEqual([cleared.uomLargest, cleared.uomSmallest, cleared.uomRelation, cleared.uomPurchase.symbol], [null, null, null, 'KGS']);
    // The purchase unit follows the stock unit while there is no conversion
    assert.equal(ok(await call('put', `/stock-items/${item._id}`, { uom: String(litre._id) })).item.uomPurchase.symbol, 'LTR');
  });

  it('a parent item cannot be the item itself or one of its children', async () => {
    const a = await create({ name: 'A' });
    const b = await create({ name: 'B', parentItem: a._id });
    const c = await create({ name: 'C', parentItem: b._id });
    refused(await call('put', `/stock-items/${a._id}`, { parentItem: a._id }), 400, /itself/);
    refused(await call('put', `/stock-items/${a._id}`, { parentItem: c._id }), 400, /child/);
    refused(await call('delete', `/stock-items/${b._id}`), 409, /parent item/, 'MASTER_IN_USE');
    ok(await call('put', `/stock-items/${c._id}`, { parentItem: null }));
    ok(await call('delete', `/stock-items/${b._id}`));
  });

  it('items saved before the new fields existed keep working', async () => {
    const { insertedId } = await StockItem.collection.insertOne({
      company: company._id, name: 'Old Item', code: 'ITM-050', gstRate: 18, currentStock: 0, status: 'active', createdAt: new Date(), updatedAt: new Date(),
    });
    const { item } = ok(await call('get', `/stock-items/${insertedId}`));
    assert.equal(item.isInventoryItem, undefined);
    await assertStockMasters(company._id, { itemIds: [insertedId], warehouseIds: [godown._id], requireActive: true });
    // One field can be changed without filling the new ones
    assert.equal(ok(await call('patch', `/stock-items/${insertedId}`, { status: 'inactive' })).item.status, 'inactive');
    refused(await call('put', `/stock-items/${insertedId}`, { category: null }), 400, /Category is required/);
    assert.equal(ok(await call('put', `/stock-items/${insertedId}`, form({ name: 'Old Item' }))).item.uom.symbol, 'KGS');
  });

  it('the list searches, filters and gives pages; without a page every item is returned', async () => {
    STOCK_ITEM_OPTIONS.itemGroup.push('Raw');
    const medicine = await ItemCategory.create({ company: company._id, name: 'Medicine', code: 'ICAT-2' });
    for (let i = 1; i <= 23; i++) await create({ name: `Feed ${i}`, partNo: `P-${i}` });
    await create({ name: 'Vaccine (ND)', category: String(medicine._id), itemGroup: 'Raw', status: 'inactive' });

    const list = async (query) => ok(await call('get', `/stock-items${query}`));
    const second = await list('?page=2&limit=20');
    assert.deepEqual([second.items.length, second.pagination], [4, { page: 2, limit: 20, total: 24, totalPages: 2 }]);
    assert.equal((await list('?page=9')).pagination.page, 2);
    const all = await list('');
    assert.deepEqual([all.items.length, all.pagination], [24, undefined]);
    const names = async (query) => (await list(query)).items.map((i) => i.name);
    assert.deepEqual(await names('?page=1&search=vaccine%20(nd)'), ['Vaccine (ND)']);
    assert.deepEqual(await names('?page=1&search=itm-003'), ['Feed 3']);
    assert.deepEqual(await names('?page=1&search=P-17'), ['Feed 17']);
    assert.deepEqual(await names(`?page=1&category=${medicine._id}`), ['Vaccine (ND)']);
    assert.deepEqual(await names('?page=1&itemGroup=Raw'), ['Vaccine (ND)']);
    assert.deepEqual(await names('?page=1&status=inactive'), ['Vaccine (ND)']);
    assert.deepEqual(await names('?page=1&search=.*'), []);
    refused(await call('get', '/stock-items?category=abc'), 400, /category filter/);
  });

  it('a used item keeps its stock unit and is made inactive instead of deleted', async () => {
    const item = await create(converted());
    await StockItem.updateOne({ _id: item._id }, { currentStock: 25 });
    assert.equal(ok(await call('get', `/stock-items/${item._id}`)).isUsed, true);
    refused(await call('put', `/stock-items/${item._id}`, { uom: String(bag._id) }), 409, /already used/, 'STOCK_UOM_LOCKED');
    refused(await call('put', `/stock-items/${item._id}`, { isInventoryItem: false }), 409, /in stock/, 'ITEM_HAS_STOCK');
    refused(await call('delete', `/stock-items/${item._id}`), 409, /inactive/, 'MASTER_IN_USE');
    assert.equal(ok(await call('put', `/stock-items/${item._id}`, { status: 'inactive' })).item.status, 'inactive');
    assert.equal((await StockItem.findById(item._id)).currentStock, 25);
  });

  it('an item in a supplier or buyer profile, and a unit used in a conversion, cannot be deleted', async () => {
    const item = await create(converted());
    await Vendor.collection.insertOne({ companyId: company._id, vendorCode: `V${n}`, accountingCode: `AV${n}`, vendorName: 'V', mappedStockItemIds: [new mongoose.Types.ObjectId(item._id)] });
    refused(await call('delete', `/stock-items/${item._id}`), 409, /supplier/, 'MASTER_IN_USE');
    await Vendor.collection.deleteMany({ companyId: company._id });
    await Customer.collection.insertOne({ companyId: company._id, customerCode: `C${n}`, accountingCode: `AC${n}`, customerName: 'C', mappedStockItemIds: [new mongoose.Types.ObjectId(item._id)] });
    refused(await call('delete', `/stock-items/${item._id}`), 409, /buyer/, 'MASTER_IN_USE');
    await Customer.collection.deleteMany({ companyId: company._id });
    refused(await call('delete', `/uoms/${bag._id}`), 409, /stock items/, 'MASTER_IN_USE');
    ok(await call('delete', `/stock-items/${item._id}`));
    ok(await call('delete', `/uoms/${bag._id}`));
  });

  it('an item that is not an Inventory Item cannot get stock', async () => {
    const service = await create({ name: 'Repair', isInventoryItem: false });
    await assert.rejects(
      assertStockMasters(company._id, { itemIds: [service._id], warehouseIds: [godown._id], requireActive: true }),
      /not an Inventory Item/
    );
    refused(await call('post', '/stock-items', form({ name: 'Rent', isInventoryItem: false, openingStock: 5 })), 400, /opening stock/);
  });

  it('follows the permissions and stays inside the company', async () => {
    const item = await create();
    const reader = await user(['ledgers.read']);
    ok(await call('get', '/stock-items/options', null, reader));
    ok(await call('get', `/stock-items/${item._id}`, null, reader));
    assert.equal((await call('post', '/stock-items', form({ name: 'No' }), reader)).status, 403);
    assert.equal((await call('put', `/stock-items/${item._id}`, { name: 'No' }, reader)).status, 403);
    assert.equal((await call('delete', `/stock-items/${item._id}`, null, reader)).status, 403);
    const stranger = await user(['purchasing.read']);
    assert.equal((await call('get', `/stock-items/${item._id}`, null, stranger)).status, 403);
    refused(await call('get', `/stock-items/${MISSING_ID}`), 404, /not found/);
    refused(await call('put', '/stock-items/abc', { name: 'x' }), 404, /not found/);
  });
});

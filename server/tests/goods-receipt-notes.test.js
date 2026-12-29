import { describe, it, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import { getCompanyAdminDefaultPermissions, isComingSoonExecutablePermission } from '../src/config/modulesRegistry.js';
import AuditLog from '../src/models/AuditLog.js';
import Branch from '../src/models/Branch.js';
import Company from '../src/models/Company.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import ItemCategory from '../src/models/ItemCategory.js';
import Role from '../src/models/Role.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import Transporter from '../src/models/Transporter.js';
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import User from '../src/models/User.js';
import Vendor from '../src/models/Vendor.js';
import Voucher from '../src/models/Voucher.js';
import VoucherLink from '../src/models/VoucherLink.js';
import Warehouse from '../src/models/Warehouse.js';
import { getStockValues } from '../src/services/stockBalanceService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_goods_receipt_test?replicaSet=rs0';
const TODAY = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
const dayFromToday = (days) => new Date(new Date(`${TODAY}T00:00:00Z`).getTime() + days * 86400000).toISOString().slice(0, 10);

describe('Goods Receipt Notes', () => {
  let n = 0;
  let seq = 0;
  let company;
  let branch;
  let otherBranch;
  let godown;
  let otherGodown;
  let sharedGodown;
  let supplier;
  let transporter;
  let feed;
  let vaccine;
  let maker;
  let checker;
  let base;

  const MAKER = ['purchasing.read', 'purchasing.create', 'purchasing.update', 'purchasing.delete', 'purchasing.print'];
  const CHECKER = ['purchasing.read', 'purchasing.approve', 'purchasing.delete'];

  // The app sends the user's active branch with every request; so do these tests
  const branchOf = new Map();
  const signed = (req, token) => req.set('Authorization', `Bearer ${token}`).set('X-Company-Id', String(company._id)).set('X-Branch-Id', branchOf.get(token));
  const user = async (name, permissions, branches = [branch._id]) => {
    const role = await Role.create({ name: `${name} ${++seq}`, key: `grn_${seq}`, company: company._id, permissions, status: 'active' });
    const doc = await User.create({
      name, email: `${name.toLowerCase()}${seq}@grn.test`, passwordHash: 'x'.repeat(60), status: 'active', roles: [role._id],
      assignedCompanies: [company._id], defaultCompany: company._id, assignedBranches: branches, defaultBranch: branches[0], allBranchesAccess: false,
    });
    const token = generateToken(doc);
    branchOf.set(token, String(branches[0]));
    return token;
  };
  const call = (method, path, token, body) => {
    const req = signed(request(app)[method](`${base}${path}`), token);
    return body ? req.send(body) : req;
  };
  const form = (extra = {}) => ({
    branch: String(branch._id), date: TODAY, godown: String(godown._id), supplier: String(supplier._id),
    challanNumber: 'DC-101', challanDate: TODAY, supplierInvoiceNumber: 'INV-55', supplierInvoiceDate: TODAY,
    transporter: String(transporter._id), vehicleNumber: 'mp04 ab 1234', lrNumber: 'LR-9', remarks: 'Checked at gate',
    items: [
      { stockItem: String(feed._id), orderedQuantity: 100, receivedQuantity: 100, rejectedQuantity: 4, rejectionReason: 'Torn bags', rate: 50.5 },
      { stockItem: String(vaccine._id), receivedQuantity: 10, rate: 200 },
    ],
    ...extra,
  });
  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const refused = (res, status, pattern) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    assert.match(res.body.error.message, pattern);
    return res.body.error;
  };
  const create = async (extra, token = maker) => ok(await call('post', '', token, form(extra)), 201).receipt;
  const submitted = async (extra) => {
    const receipt = await create(extra);
    ok(await call('post', `/${receipt._id}/submit`, maker));
    return receipt;
  };
  const approved = async (extra) => {
    const receipt = await submitted(extra);
    ok(await call('post', `/${receipt._id}/approve`, checker));
    return receipt;
  };
  const stock = async (item) => (await StockItem.findById(item._id).lean()).currentStock;
  const movements = (receipt) => StockMovement.find({ inventoryVoucher: receipt._id }).sort({ quantity: -1 }).lean();

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    await Promise.all([InventoryVoucher, StockMovement, StockItem, User, Role].map((M) => M.syncIndexes()));
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });
  beforeEach(async () => {
    n++;
    company = await Company.create({
      name: `GRN Co ${n}`, code: `GR${n}`, address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001',
      financialYearFrom: new Date('2020-04-01'), booksBeginningFrom: new Date('2020-04-01'), status: 'active',
    });
    base = `/api/companies/${company._id}/inventory-vouchers/goods-receipts`;
    [branch, otherBranch] = await Branch.create([
      { company: company._id, name: 'Jamani', code: `JAM${n}`, status: 'active' },
      { company: company._id, name: 'Betul', code: `BET${n}`, status: 'active' },
    ], { ordered: true });
    [godown, otherGodown, sharedGodown] = await Warehouse.create([
      { company: company._id, branch: branch._id, name: 'Jamani Godown', code: 'WH-J' },
      { company: company._id, branch: otherBranch._id, name: 'Betul Godown', code: 'WH-B' },
      { company: company._id, branch: null, name: 'Central Godown', code: 'WH-C' },
    ], { ordered: true });
    supplier = await Vendor.create({
      companyId: company._id, vendorCode: `PTY-${n}`, accountingCode: `ACC-SUP-${n}`, vendorName: 'Narmada Feeds', gstin: '23ABCPS1234D1Z5',
      address: 'Main Road', city: 'Bhopal', state: 'Madhya Pradesh', pinCode: '462001', status: 'Active',
    });
    transporter = await Transporter.create({ companyId: company._id, transporterCode: `TRN-${n}`, transporterName: 'Shri Roadways', status: 'Active' });
    const category = await ItemCategory.create({ company: company._id, name: 'Feed', code: `FD${n}` });
    const [kg, vial] = await UnitOfMeasurement.create([
      { company: company._id, name: 'Kilograms', symbol: 'KGS', code: 'U1', decimalPlaces: 2 },
      { company: company._id, name: 'Vials', symbol: 'VIAL', code: 'U2', decimalPlaces: 0 },
    ], { ordered: true });
    [feed, vaccine] = await StockItem.create([
      { company: company._id, name: 'Layer Feed', code: 'ITM-1', category: category._id, uom: kg._id, hsnCode: '2309', gstRate: 5, costingMethod: 'Weighted Average' },
      { company: company._id, name: 'ND Vaccine', code: 'ITM-2', category: category._id, uom: vial._id, hsnCode: '3002', gstRate: 12 },
    ], { ordered: true });
    maker = await user('Maker', MAKER);
    checker = await user('Checker', CHECKER);
  });
  afterEach(() => mock.restoreAll());

  it('a draft takes details from the masters, calculates on the accepted quantity and moves no stock', async () => {
    const { receipt, movements: moved } = ok(
      await call('post', '', maker, form({ items: [{ ...form().items[0], gstRate: 99, itemName: 'Fake', quantity: 9999, totalAmount: 1 }, form().items[1]] })),
      201
    );
    assert.equal(receipt.status, 'draft');
    assert.equal(receipt.voucherNumber, 'GRN-0001');
    assert.equal(receipt.goodsReceipt.supplierName, 'Narmada Feeds');
    assert.equal(receipt.goodsReceipt.supplierCode, `ACC-SUP-${n}`);
    assert.equal(receipt.goodsReceipt.supplierGstin, '23ABCPS1234D1Z5');
    assert.equal(receipt.goodsReceipt.supplierAddress, 'Main Road, Bhopal, Madhya Pradesh, 462001');
    assert.equal(receipt.goodsReceipt.transporterName, 'Shri Roadways');
    assert.equal(receipt.goodsReceipt.vehicleNumber, 'MP04 AB 1234');
    const [row] = receipt.items;
    assert.deepEqual(
      [row.itemName, row.itemCode, row.itemCategory.name, row.uom, row.hsnCode, row.orderedQuantity, row.receivedQuantity, row.rejectedQuantity, row.quantity],
      ['Layer Feed', 'ITM-1', 'Feed', 'KGS', '2309', 100, 100, 4, 96]
    );
    assert.deepEqual([row.taxableAmount, row.gstRate, row.gstAmount, row.totalAmount], [4848, 5, 242.4, 5090.4]);
    assert.deepEqual([receipt.subtotal, receipt.taxTotal, receipt.grandTotal], [6848, 482.4, 7330.4]);
    assert.equal(moved.length, 0);
    assert.equal(await stock(feed), 0);
  });

  it('numbers are given by the server, one after another, even when saved together', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => create({ voucherNumber: 'MINE-1' })));
    assert.deepEqual(all.map((r) => r.voucherNumber).sort(), ['GRN-0001', 'GRN-0002', 'GRN-0003', 'GRN-0004', 'GRN-0005']);
    assert.equal(ok(await call('get', '/next-number', maker)).nextNumber, 'GRN-0006');
  });

  it('submitting moves no stock; approving posts only the accepted quantity, without any accounting entry', async () => {
    const receipt = await submitted();
    assert.equal((await InventoryVoucher.findById(receipt._id)).status, 'pending_approval');
    assert.equal(await StockMovement.countDocuments({ company: company._id }), 0);
    assert.equal(await stock(feed), 0);

    const done = ok(await call('post', `/${receipt._id}/approve`, checker));
    assert.equal(done.receipt.status, 'posted');
    assert.equal(done.receipt.goodsReceipt.approvedBy.name, 'Checker');
    assert.deepEqual([await stock(feed), await stock(vaccine)], [96, 10]);
    const rows = await movements(receipt);
    assert.deepEqual(rows.map((m) => [m.movementType, m.quantity, m.rate, m.amount, m.status]), [['in', 96, 50.5, 4848, 'posted'], ['in', 10, 200, 2000, 'posted']]);
    assert.ok(rows.every((m) => String(m.warehouse) === String(godown._id) && String(m.branch) === String(branch._id) && m.voucherNumber === 'GRN-0001'));
    const value = await getStockValues(company._id, [await StockItem.findById(feed._id).lean()]);
    assert.equal(value.get(String(feed._id)), 4848);
    assert.equal(await Voucher.countDocuments({ company: company._id }), 0);
    assert.equal(await VoucherLink.countDocuments({ company: company._id }), 0);
  });

  it('stock is posted once, even when approve is pressed many times together', async () => {
    const receipt = await submitted();
    const results = await Promise.all(Array.from({ length: 6 }, () => call('post', `/${receipt._id}/approve`, checker)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409, 409, 409]);
    assert.equal((await movements(receipt)).length, 2);
    assert.equal(await stock(feed), 96);
  });

  it('nobody who created, edited or submitted a GRN can approve or reject it', async () => {
    const both = await user('Both', [...MAKER, 'purchasing.approve']);
    const own = await create({}, both);
    ok(await call('post', `/${own._id}/submit`, both));
    assert.equal(refused(await call('post', `/${own._id}/approve`, both), 403, /another user must approve/).code, 'SELF_APPROVAL_NOT_ALLOWED');
    refused(await call('post', `/${own._id}/reject`, both, { reason: 'x' }), 403, /another user must reject/);
    assert.equal(ok(await call('get', `/${own._id}`, both)).isMaker, true);
    assert.equal(ok(await call('get', `/${own._id}`, checker)).isMaker, false);

    const edited = await create();
    ok(await call('put', `/${edited._id}`, both, form({ remarks: 'changed' })));
    ok(await call('post', `/${edited._id}/submit`, maker));
    refused(await call('post', `/${edited._id}/approve`, both), 403, /another user must approve/);
    assert.equal(await stock(feed), 0);
    ok(await call('post', `/${edited._id}/approve`, checker));
  });

  it('a rejected GRN needs a reason, can be corrected and submitted again', async () => {
    const receipt = await submitted();
    refused(await call('put', `/${receipt._id}`, maker, form()), 409, /Only draft and rejected/);
    refused(await call('post', `/${receipt._id}/reject`, checker, { reason: '  ' }), 400, /reason is required/);
    const rejected = ok(await call('post', `/${receipt._id}/reject`, checker, { reason: 'Wrong rate' })).receipt;
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.goodsReceipt.rejectionReason, 'Wrong rate');
    refused(await call('post', `/${receipt._id}/approve`, checker), 409, /pending approval/);

    const edited = ok(await call('put', `/${receipt._id}`, maker, form({ items: [{ ...form().items[0], rate: 40 }] }))).receipt;
    assert.deepEqual([edited.status, edited.items.length, edited.subtotal, edited.voucherNumber], ['draft', 1, 3840, 'GRN-0001']);
    ok(await call('post', `/${receipt._id}/submit`, maker));
    const done = ok(await call('post', `/${receipt._id}/approve`, checker)).receipt;
    assert.deepEqual(done.goodsReceipt.history.map((h) => h.action), ['created', 'submitted', 'rejected', 'edited', 'submitted', 'approved']);
    assert.equal(await stock(feed), 96);
    assert.equal(await AuditLog.countDocuments({ company: company._id, targetId: receipt._id }), 6);
  });

  it('cancelling an approved GRN takes the stock back and keeps the movements as history', async () => {
    const receipt = await approved();
    refused(await call('post', `/${receipt._id}/cancel`, maker, { reason: 'x' }), 403, /only by a user who can approve/);
    refused(await call('post', `/${receipt._id}/cancel`, checker, {}), 400, /reason is required/);
    const done = ok(await call('post', `/${receipt._id}/cancel`, checker, { reason: 'Entered twice' }));
    assert.equal(done.receipt.status, 'cancelled');
    assert.equal(done.receipt.cancelReason, 'Entered twice');
    assert.deepEqual([await stock(feed), await stock(vaccine)], [0, 0]);
    assert.deepEqual((await movements(receipt)).map((m) => [m.quantity, m.status]), [[96, 'cancelled'], [10, 'cancelled']]);
    const item = await StockItem.findByIdAndUpdate(feed._id, { currentStock: 5, standardPurchaseRate: 7 }, { new: true }).lean();
    assert.equal((await getStockValues(company._id, [item])).get(String(feed._id)), 35, 'a cancelled receipt no longer sets the cost');
    refused(await call('post', `/${receipt._id}/cancel`, checker, { reason: 'again' }), 409, /already cancelled/);
    refused(await call('post', `/${receipt._id}/approve`, checker), 409, /pending approval/);
  });

  it('cancellation is refused when the material is already used', async () => {
    const receipt = await approved();
    const vouchers = await user('Issuer', ['vouchers.read', 'vouchers.create', 'vouchers.post']);
    const issue = await signed(request(app).post(`/api/companies/${company._id}/inventory-vouchers`), vouchers)
      .send({ voucherType: 'Stock Issue', date: TODAY, branch: String(branch._id), status: 'posted', items: [{ stockItem: String(feed._id), warehouse: String(godown._id), quantity: 50 }] });
    assert.equal(issue.status, 201, JSON.stringify(issue.body));
    refused(await call('post', `/${receipt._id}/cancel`, checker, { reason: 'x' }), 400, /would become negative/);
    assert.equal((await InventoryVoucher.findById(receipt._id)).status, 'posted');
    assert.equal(await stock(feed), 46);
  });

  it('drafts, rejected and pending GRNs can be cancelled without touching stock', async () => {
    const draft = await create();
    const pending = await submitted();
    for (const receipt of [draft, pending]) {
      assert.equal(ok(await call('post', `/${receipt._id}/cancel`, maker, { reason: 'Not needed' })).receipt.status, 'cancelled');
    }
    refused(await call('put', `/${draft._id}`, maker, form()), 409, /Only draft and rejected/);
    assert.equal(await StockMovement.countDocuments({ company: company._id }), 0);
  });

  it('a draft may be incomplete, but cannot be submitted until everything needed is there', async () => {
    const empty = await create({ godown: '', supplier: '', challanNumber: '', challanDate: '', supplierInvoiceNumber: '', supplierInvoiceDate: '', transporter: '', items: [] });
    const attempts = [
      [{}, null],
      [{ supplier: '' }, /Select the supplier/],
      [{ challanNumber: '' }, /Challan number and challan date/],
      [{ supplierInvoiceDate: '' }, /invoice date/],
      [{ items: [] }, /at least one item/],
      [{ items: [{ stockItem: String(feed._id), receivedQuantity: 0, rate: 5 }] }, /Received quantity must be greater than zero/],
      [{ items: [{ stockItem: String(feed._id), receivedQuantity: 5, rejectedQuantity: 1, rate: 5 }] }, /Enter the rejection reason/],
    ];
    refused(await call('post', `/${empty._id}/submit`, maker), 400, /Select the supplier/);
    for (const [change, message] of attempts.slice(1)) {
      ok(await call('put', `/${empty._id}`, maker, form(change)));
      refused(await call('post', `/${empty._id}/submit`, maker), 400, message);
    }
    ok(await call('put', `/${empty._id}`, maker, form()));
    ok(await call('post', `/${empty._id}/submit`, maker));
  });

  it('a draft with material can be saved without a godown; submitting needs one and then every row gets it', async () => {
    const draft = await create({ godown: '' });
    assert.deepEqual([draft.status, draft.destinationWarehouse, draft.items.length, draft.grandTotal], ['draft', null, 2, 7330.4]);
    assert.ok(draft.items.every((row) => row.warehouse === null));
    ok(await call('put', `/${draft._id}`, maker, form({ godown: '', remarks: 'still waiting' })));
    refused(await call('post', `/${draft._id}/submit`, maker), 400, /Select the godown before submitting/);
    assert.equal((await InventoryVoucher.findById(draft._id)).status, 'draft');
    assert.equal(ok(await call('get', '', maker)).receipts.length, 1);

    const ready = ok(await call('put', `/${draft._id}`, maker, form())).receipt;
    assert.ok(ready.items.every((row) => row.warehouse === String(godown._id)));
    ok(await call('post', `/${draft._id}/submit`, maker));
    ok(await call('post', `/${draft._id}/approve`, checker));
    assert.ok((await movements(draft)).every((m) => String(m.warehouse) === String(godown._id)));
    assert.equal(await stock(feed), 96);

    const unused = await create({ godown: '' });
    assert.equal(ok(await call('post', `/${unused._id}/cancel`, maker, { reason: 'Not needed' })).receipt.status, 'cancelled');
  });

  it('other stock vouchers, and an approved GRN, still need a godown on every row', async () => {
    const row = { stockItem: feed._id, quantity: 1 };
    const doc = (extra) => new InventoryVoucher({ company: company._id, voucherNumber: 'X-1', items: [row], ...extra });
    for (const extra of [{ voucherType: 'Stock Receipt', status: 'draft' }, { voucherType: 'Goods Receipt Note', status: 'posted' }]) {
      await assert.rejects(doc(extra).validate(), /Godown is required/);
    }
    await doc({ voucherType: 'Goods Receipt Note', status: 'draft' }).validate();
  });

  it('wrong values are refused with a clear message', async () => {
    const row = (extra) => ({ items: [{ ...form().items[0], ...extra }] });
    const inactive = await Vendor.create({ companyId: company._id, vendorCode: `PTY-X${n}`, accountingCode: `ACC-X${n}`, vendorName: 'Old Supplier', status: 'Inactive' });
    const foreign = await Warehouse.create({ company: new mongoose.Types.ObjectId(), name: 'Foreign', code: 'F1' });
    const cases = [
      [{ date: dayFromToday(1) }, /cannot be in the future/],
      [{ date: '2019-01-01' }, /cannot precede company books/],
      [{ date: '2026-02-31' }, /not a valid date/],
      [{ date: '' }, /date is required/],
      [{ godown: String(otherGodown._id) }, /belongs to another branch/],
      [{ godown: String(foreign._id) }, /was not found/],
      [{ supplier: String(inactive._id) }, /is inactive/],
      [{ supplier: 'abc' }, /supplier was not found/],
      [row({ stockItem: '' }), /select an item/],
      [row({ rejectedQuantity: 101 }), /cannot be more than received/],
      [row({ receivedQuantity: -5 }), /greater than zero/],
      [row({ receivedQuantity: 'ten' }), /valid number/],
      [row({ receivedQuantity: 10.555 }), /at most 2 decimal places/],
      [{ items: [{ stockItem: String(vaccine._id), receivedQuantity: 1.5, rate: 1 }] }, /whole number/],
      [row({ rate: -1 }), /cannot be negative/],
      [row({ rate: 'abc' }), /valid number/],
      [{ remarks: 'x'.repeat(1001) }, /1000 characters/],
      [{ challanNumber: { $gt: '' } }, /must be text/],
    ];
    for (const [change, message] of cases) {
      const res = await call('post', '', maker, form(change));
      assert.ok([400, 404].includes(res.status), JSON.stringify([change, res.body]));
      assert.match(res.body.error.message, message);
    }
    assert.equal(await InventoryVoucher.countDocuments({ company: company._id }), 0);
    assert.equal((await create({ godown: String(sharedGodown._id) })).destinationWarehouse.name, 'Central Godown');
  });

  it('approval checks the masters again and leaves the GRN pending when something is wrong', async () => {
    const receipt = await submitted();
    await StockItem.updateOne({ _id: vaccine._id }, { status: 'inactive' });
    refused(await call('post', `/${receipt._id}/approve`, checker), 400, /ND Vaccine" is inactive/);
    await StockItem.updateOne({ _id: vaccine._id }, { status: 'active' });

    mock.method(StockItem, 'updateOne', async () => { throw new Error('database went away'); }, { times: 1 });
    assert.equal((await call('post', `/${receipt._id}/approve`, checker)).status, 500);
    const after = await InventoryVoucher.findById(receipt._id).lean();
    assert.deepEqual([after.status, after.goodsReceipt.approvedBy, after.goodsReceipt.history.length], ['pending_approval', null, 2]);
    assert.equal((await movements(receipt)).length, 0);
    assert.equal(await stock(feed), 0);
    ok(await call('post', `/${receipt._id}/approve`, checker));
    assert.equal(await stock(feed), 96);
  });

  it('approval and stock are one transaction: nothing is visible halfway and nothing is left when the server stops', async () => {
    const receipt = await submitted();
    const real = StockItem.updateOne.bind(StockItem);
    const seen = [];
    let calls = 0;
    // The second item fails, and so does everything the server could still try to repair by hand
    mock.method(StockItem, 'updateOne', async (...args) => {
      if (++calls === 1) return real(...args);
      const doc = await InventoryVoucher.findById(receipt._id).lean();
      seen.push([doc.status, await StockMovement.countDocuments({ inventoryVoucher: receipt._id }), await stock(feed)]);
      throw new Error('server stopped');
    });
    const repairs = [
      mock.method(InventoryVoucher, 'updateOne', async () => { throw new Error('server stopped'); }),
      mock.method(StockMovement, 'deleteMany', async () => { throw new Error('server stopped'); }),
    ];
    assert.equal((await call('post', `/${receipt._id}/approve`, checker)).status, 500);
    assert.deepEqual(repairs.map((m) => m.mock.callCount()), [0, 0]);
    mock.restoreAll();

    assert.deepEqual(seen, [['pending_approval', 0, 0]]);
    const after = await InventoryVoucher.findById(receipt._id).lean();
    assert.deepEqual([after.status, after.postedAt, after.goodsReceipt.history.length], ['pending_approval', null, 2]);
    assert.equal((await movements(receipt)).length, 0);
    assert.deepEqual([await stock(feed), await stock(vaccine)], [0, 0]);
    assert.equal(await AuditLog.countDocuments({ targetId: receipt._id, action: 'GRN_APPROVED' }), 0);

    ok(await call('post', `/${receipt._id}/approve`, checker));
    assert.deepEqual([await stock(feed), await stock(vaccine)], [96, 10]);
  });

  it('a database without transactions still approves, and takes a failed approval back by hand', async () => {
    const noTransactions = () => mock.method(mongoose, 'startSession', async () => ({
      withTransaction: async () => { throw new Error('Transaction numbers are only allowed on a replica set member or mongos'); },
      endSession: async () => {},
    }));
    const receipt = await submitted();
    noTransactions();
    mock.method(StockItem, 'updateOne', async () => { throw new Error('database went away'); }, { times: 1 });
    assert.equal((await call('post', `/${receipt._id}/approve`, checker)).status, 500);
    const after = await InventoryVoucher.findById(receipt._id).lean();
    assert.deepEqual([after.status, after.goodsReceipt.approvedBy, after.goodsReceipt.history.length], ['pending_approval', null, 2]);
    assert.equal((await movements(receipt)).length, 0);
    ok(await call('post', `/${receipt._id}/approve`, checker));
    assert.equal(await stock(feed), 96);
  });

  it('a failed cancellation leaves the GRN approved and the stock as it was', async () => {
    const receipt = await approved();
    const real = StockItem.updateOne.bind(StockItem);
    let calls = 0;
    mock.method(StockItem, 'updateOne', (...args) => (++calls === 2 ? Promise.reject(new Error('database went away')) : real(...args)));
    assert.equal((await call('post', `/${receipt._id}/cancel`, checker, { reason: 'x' })).status, 500);
    mock.restoreAll();
    const after = await InventoryVoucher.findById(receipt._id).lean();
    assert.deepEqual([after.status, after.cancelReason, after.goodsReceipt.cancelledBy], ['posted', '', null]);
    assert.deepEqual([await stock(feed), await stock(vaccine)], [96, 10]);
    assert.ok((await movements(receipt)).every((m) => m.status === 'posted'));
  });

  it('a fully rejected delivery can be approved and adds nothing to stock', async () => {
    const receipt = await approved({ items: [{ stockItem: String(feed._id), receivedQuantity: 20, rejectedQuantity: 20, rejectionReason: 'Wet', rate: 10 }] });
    const doc = await InventoryVoucher.findById(receipt._id).lean();
    assert.deepEqual([doc.status, doc.grandTotal, await stock(feed)], ['posted', 0, 0]);
    assert.equal((await movements(receipt)).length, 0);
  });

  it('the same challan of the same supplier gives a warning', async () => {
    await create();
    const second = ok(await call('post', '', maker, form({ challanNumber: 'dc-101' })), 201);
    assert.match(second.warnings[0], /already entered in GRN-0001/);
    assert.deepEqual(ok(await call('post', '', maker, form({ challanNumber: 'DC-102' })), 201).warnings, []);
  });

  it('the general stock voucher functions cannot create, show, post or cancel a GRN', async () => {
    const receipt = await submitted();
    const clerk = await user('Clerk', ['vouchers.read', 'vouchers.create', 'vouchers.post', 'vouchers.cancel', 'vouchers.delete']);
    const old = (method, path, body = {}) => signed(request(app)[method](`/api/companies/${company._id}/inventory-vouchers${path}`), clerk).send(body);
    const item = { stockItem: String(feed._id), warehouse: String(godown._id), quantity: 5 };
    refused(await old('post', '', { voucherType: 'Goods Receipt Note', date: TODAY, branch: String(branch._id), items: [item] }), 409, /GRN page only/);
    refused(await old('post', `/${receipt._id}/post`), 409, /GRN page only/);
    refused(await old('post', `/${receipt._id}/cancel`, { reason: 'x' }), 409, /GRN page only/);
    assert.equal((await old('get', `/${receipt._id}`)).status, 404);
    assert.equal((await old('get', '')).body.data.length, 0);
    assert.equal((await old('get', '?voucherType=Goods%20Receipt%20Note')).body.data.length, 0);
    const other = await old('post', '', { voucherType: 'Stock Receipt', date: TODAY, branch: String(branch._id), status: 'posted', items: [item] });
    assert.equal(other.status, 201, JSON.stringify(other.body));
    assert.equal(other.body.data.voucher.voucherNumber, 'REC-0001');
    assert.equal((await old('get', '')).body.data.length, 1);
    assert.equal((await InventoryVoucher.findById(receipt._id)).status, 'pending_approval');
  });

  it('each action needs its own permission and vouchers.* rights are not enough', async () => {
    const receipt = await submitted();
    const viewer = await user('Viewer', ['purchasing.read']);
    const accountant = await user('Accountant', ['vouchers.read', 'vouchers.create', 'vouchers.post', 'vouchers.approve', 'ledgers.read']);
    assert.equal((await call('get', '', viewer)).status, 200);
    assert.equal((await call('get', '', accountant)).status, 403);
    for (const [method, path, body] of [['post', '', form()], ['put', `/${receipt._id}`, form()], ['post', `/${receipt._id}/submit`], ['post', `/${receipt._id}/approve`], ['post', `/${receipt._id}/reject`, { reason: 'x' }], ['post', `/${receipt._id}/cancel`, { reason: 'x' }]]) {
      assert.equal((await call(method, path, viewer, body)).status, 403, path);
      assert.equal((await call(method, path, accountant, body)).status, 403, path);
    }
    assert.equal((await call('post', `/${receipt._id}/approve`, maker)).status, 403);

    // The app needs the branch list to open any page; a GRN user gets only the assigned branches
    const list = await signed(request(app).get(`/api/companies/${company._id}/branches`), viewer);
    assert.deepEqual(ok(list).branches.map((b) => b.name), ['Jamani']);
  });

  it('users see and act only on GRNs of their own branches and company', async () => {
    const receipt = await submitted();
    const betul = await user('Betul', [...MAKER, ...CHECKER], [otherBranch._id]);
    assert.equal(ok(await call('get', '', betul)).receipts.length, 0);
    for (const [method, path, body] of [['get', ''], ['put', '', form()], ['post', '/submit'], ['post', '/approve'], ['post', '/reject', { reason: 'x' }], ['post', '/cancel', { reason: 'x' }]]) {
      assert.equal((await call(method, `/${receipt._id}${path}`, betul, body)).status, 403, path);
    }
    assert.equal((await call('post', '', betul, form())).status, 403);
    assert.equal((await call('post', '', betul, form({ branch: 'all' }))).status, 403);
    assert.equal((await call('get', '/not-an-id', maker)).status, 404);

    const elsewhere = await Company.create({
      name: `Other ${n}`, code: `OT${n}`, address: 'x', country: 'India', state: 'Goa', city: 'x', pincode: '403001',
      financialYearFrom: new Date('2020-04-01'), booksBeginningFrom: new Date('2020-04-01'), status: 'active',
    });
    const cross = await request(app).get(`/api/companies/${elsewhere._id}/inventory-vouchers/goods-receipts/${receipt._id}`).set('Authorization', `Bearer ${maker}`);
    assert.equal(cross.status, 403);
  });

  it('the list can be searched, filtered and paged, with counts per status', async () => {
    await create({ challanNumber: 'AA-1' });
    await submitted({ challanNumber: 'BB-2', date: dayFromToday(-3) });
    await approved({ challanNumber: 'CC-3', godown: String(sharedGodown._id) });
    const list = async (qs) => ok(await call('get', qs, maker));
    const numbers = async (qs) => (await list(qs)).receipts.map((r) => r.voucherNumber).sort();
    const all = await list('');
    assert.deepEqual(all.counts, { draft: 1, pending_approval: 1, posted: 1 });
    assert.deepEqual(await numbers('?search=bb-2'), ['GRN-0002']);
    assert.deepEqual((await numbers('?search=narmada')).length, 3);
    assert.deepEqual(await numbers('?search=(('), []);
    assert.deepEqual(await numbers('?status=posted'), ['GRN-0003']);
    assert.deepEqual(await numbers(`?godown=${sharedGodown._id}`), ['GRN-0003']);
    assert.deepEqual(await numbers(`?startDate=${dayFromToday(-3)}&endDate=${dayFromToday(-3)}`), ['GRN-0002']);
    const page = await list('?limit=2&page=2');
    assert.deepEqual([page.receipts.length, page.pagination.total, page.pagination.totalPages], [1, 3, 2]);
    assert.equal(all.receipts[0].goodsReceipt.history, undefined);
  });

  it('purchasing permissions can be granted; the other planned modules stay locked', async () => {
    assert.equal(isComingSoonExecutablePermission('purchasing.approve'), false);
    assert.equal(isComingSoonExecutablePermission('inventory_management.approve'), true);
    assert.equal(isComingSoonExecutablePermission('sales_distribution.create'), true);
    assert.ok(getCompanyAdminDefaultPermissions().includes('purchasing.approve'));
  });
});

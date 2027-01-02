import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_master_delete_test';
const PERMS = ['village_master', 'village', 'fpo', 'service_providers', 'sundry_debtors', 'sundry_creditors'];

describe('Delete for FPO, villages and party profiles', () => {
  let server, baseUrl, company, other, adminToken, readToken, otherToken, fpo;
  const col = (name) => mongoose.connection.db.collection(name);
  const names = {};
  const insert = async (model, doc) => (await col(names[model]).insertOne({ createdAt: new Date(), ...doc })).insertedId;
  const exists = async (model, _id) => Boolean(await col(names[model]).findOne({ _id }));
  const del = async (path, token = adminToken) => {
    const res = await fetch(`${baseUrl}/api${path}`, { method: 'DELETE', headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, json: await res.json() };
  };
  const village = (extra = {}) => insert('VillageMaster', { villageCode: 'VIL-0001', villageName: 'Harrai', fpoId: fpo, fpoCode: 'FPO-001', companyId: company._id, status: 'active', ...extra });
  const mapping = (extra = {}) => insert('Village', { village_id: 'VIL-001', village_code: 'VIL-001', village_name: 'Deori', fpo_id: fpo, branch_id: new mongoose.Types.ObjectId(), company_id: company._id, status: 'active', ...extra });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    for (const m of Object.values(mongoose.models)) names[m.modelName] = m.collection.name;
    const base = { address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' };
    company = await Company.create({ ...base, name: 'Delete Co', code: 'DEL' });
    other = await Company.create({ ...base, name: 'Other Co', code: 'OTH' });
    const user = async (key, permissions, companyDoc) => {
      const role = await Role.create({ key, name: key, permissions, isSystem: false, status: 'active' });
      const u = await User.create({ name: key, email: `${key}@fids.local`, passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [role._id], assignedCompanies: [companyDoc._id], status: 'active' });
      return generateToken({ ...u.toObject(), roles: [role] });
    };
    const full = PERMS.flatMap((p) => [`${p}.read`, `${p}.update`, `${p}.disable`]);
    adminToken = await user('del_admin', full, company);
    otherToken = await user('del_other', full, other);
    readToken = await user('del_reader', PERMS.flatMap((p) => [`${p}.read`, `${p}.update`]), company);
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', () => { baseUrl = `http://127.0.0.1:${server.address().port}`; r(); }); });
  });

  beforeEach(async () => {
    for (const m of ['Fpo', 'VillageMaster', 'Village', 'VillageMappingHistory', 'ServiceProviderProfile', 'SundryDebtorProfile', 'SundryCreditorProfile', 'Branch', 'Customer', 'HatcheryDocDispatch']) await col(names[m]).deleteMany({});
    fpo = await insert('Fpo', { fpoCode: 'FPO-001', fpoName: 'Test FPO', company: company._id, status: 'active' });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  test('an unused Village Master record is deleted and the action is recorded', async () => {
    const id = await village();
    const res = await del(`/village-masters/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.json.data.code, 'VIL-0001');
    assert.equal(await exists('VillageMaster', id), false);
    const log = await col(names.AuditLog).findOne({ action: 'VILLAGE_DELETED', targetId: id });
    assert.equal(log.targetName, 'Harrai');
    assert.equal(String(log.company), String(company._id));
    assert.equal((await del(`/village-masters/${id}`)).status, 404);
  });

  test('a village used by a Service Provider or a dispatch is kept and the message says where', async () => {
    const id = await village();
    await insert('ServiceProviderProfile', { companyId: company._id, villageId: id, fpoId: fpo, accountCode: 'ACC-SPO-0001', accountName: 'Kavita' });
    await insert('HatcheryDocDispatch', { company: company._id, village: id, dispatchNumber: 'D-1' });
    const res = await del(`/village-masters/${id}`);
    assert.equal(res.status, 409);
    assert.equal(res.json.error.code, 'RECORD_IN_USE');
    assert.match(res.json.error.message, /Hatchery Dispatch \(1\), Service Provider Profile \(1\)/);
    assert.equal(await exists('VillageMaster', id), true);
  });

  test('a village mapping is deleted and its history stays', async () => {
    const id = await mapping();
    await insert('VillageMappingHistory', { village_ref: id, village_id: 'VIL-001', fpo_id: fpo, company_id: company._id, action: 'ASSIGNED' });
    assert.equal((await del(`/villages/${id}`)).status, 200);
    assert.equal(await exists('Village', id), false);
    assert.equal(await col(names.VillageMappingHistory).countDocuments({ village_ref: id }), 1);
    assert.equal((await del(`/fpos/${fpo}`)).status, 200, 'history alone does not keep the FPO');
  });

  test('an FPO is kept while anything uses it: village, branch (by id or only by code), buyer list', async () => {
    const cases = [
      ['VillageMaster', () => village(), /Village Master \(1\)/],
      ['Village', () => mapping(), /Village Mapping \(1\)/],
      ['Branch', () => insert('Branch', { company: company._id, name: 'B1', code: 'B1', fpoId: fpo }), /Branch \(1\)/],
      ['Branch', () => insert('Branch', { company: company._id, name: 'B2', code: 'B2', fpoId: null, fpoCode: 'FPO-001' }), /Branch \(1\)/],
      ['Customer', () => insert('Customer', { company: company._id, name: 'Buyer', mappedFpoIds: [new mongoose.Types.ObjectId(), fpo] }), /Buyer Profile \(1\)/],
    ];
    for (const [model, add, expected] of cases) {
      const id = await add();
      const res = await del(`/fpos/${fpo}`);
      assert.equal(res.status, 409, model);
      assert.match(res.json.error.message, expected);
      await col(names[model]).deleteOne({ _id: id });
    }
    assert.equal((await del(`/fpos/${fpo}`)).status, 200);
    assert.equal(await exists('Fpo', fpo), false);
  });

  test('Service Provider, Sundry Debtor and Sundry Creditor are deleted only inside their company; ledgers stay', async () => {
    const ledger = (await col(names.Ledger).insertOne({ company: company._id, name: 'Party GL' })).insertedId;
    for (const [model, path] of [['ServiceProviderProfile', 'service-providers'], ['SundryDebtorProfile', 'sundry-debtors'], ['SundryCreditorProfile', 'sundry-creditors']]) {
      const id = await insert(model, { companyId: company._id, accountCode: 'ACC-1', accountName: 'Party', generalLedgerId: ledger, status: 'Active' });
      const url = (c) => `/companies/${c._id}/${path}/${id}`;
      assert.equal((await del(url(other), otherToken)).status, 404, `${path}: other company`);
      assert.equal((await del(url(company), otherToken)).status, 403, `${path}: no access to the company`);
      assert.equal((await del(url(company), readToken)).status, 403, `${path}: no permission`);
      assert.equal((await del(url(company), null)).status, 401, `${path}: not signed in`);
      assert.equal(await exists(model, id), true);
      assert.equal((await del(url(company))).status, 200, path);
      assert.equal(await exists(model, id), false);
    }
    assert.equal(await exists('Ledger', ledger), true);
  });

  test('FPO and villages: permission, sign-in, other company and invalid id', async () => {
    const paths = [`/fpos/${fpo}`, `/village-masters/${await village({ fpoId: null })}`, `/villages/${await mapping({ fpo_id: null })}`];
    for (const path of paths) {
      assert.equal((await del(path, null)).status, 401, path);
      assert.equal((await del(path, readToken)).status, 403, path);
      assert.equal((await del(path, otherToken)).status, 403, path);
      assert.equal((await del(path.replace(/[^/]+$/, 'abc'))).status, 400, path);
    }
    assert.equal(await exists('Fpo', fpo), true);
  });
});

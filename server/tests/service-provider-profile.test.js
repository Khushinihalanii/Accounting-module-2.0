import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Fpo from '../src/models/Fpo.js';
import { VillageMaster } from '../src/models/VillageMaster.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import ServiceProviderProfile from '../src/models/ServiceProviderProfile.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_sp_profile_test';

function apiCall(baseUrl, path, { method = 'GET', token = '', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    const req = http.request({ hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`, method, headers }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => { try { resolve({ status: res.statusCode, json: JSON.parse(raw) }); } catch { resolve({ status: res.statusCode, text: raw }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

describe('Service Provider Profile – Backend API, Validation & RBAC', () => {
  let server, baseUrl, company, spToken, ledgerOnlyToken, fpo, village, createdId;

  const valid = (overrides = {}) => ({
    accountSubType: 'Individual Service Provider',
    accountName: 'Kavita Yadav',
    serviceProviderName: 'Kavita Yadav',
    fatherName: 'Ramesh Yadav',
    husbandName: 'Mohan Yadav',
    dateOfBirth: '1991-05-12',
    dateOfJoining: '2024-01-01',
    spoCode: 'SPO-T-001',
    fpoId: String(fpo._id),
    villageId: String(village._id),
    address: 'Main Road, Harrai',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Sagar',
    pinCode: '470226',
    mobile: '9876543210',
    pan: 'ABCPY1234D',
    aadhaarNumber: '234567890123',
    bankName: 'State Bank of India',
    bankAccountNumber: '12345678901234',
    bankIfscCode: 'SBIN0001234',
    bankBranch: 'Deori Main',
    nomineeDetails: { name: 'Mohan Yadav', relationship: 'Spouse', aadhaarNumber: '345678901234' },
    tdsApplicable: true,
    tdsSection: '194Q',
    billAllocationMethod: 'Agst Ref',
    ...overrides,
  });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    company = await Company.create({ name: 'SP Test Co', code: 'SPT', address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    const spRole = await Role.create({ key: 'sp_admin_t', name: 'SP_ADMIN_T', permissions: ['service_providers.read', 'service_providers.create', 'service_providers.update', 'service_providers.disable'], isSystem: false, status: 'active' });
    const lRole = await Role.create({ key: 'l_only_sp', name: 'L_ONLY_SP', permissions: ['ledgers.read'], isSystem: false, status: 'active' });
    const u1 = await User.create({ name: 'SP Admin', email: 'spadmin@fids.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [spRole._id], assignedCompanies: [company._id], status: 'active' });
    const u2 = await User.create({ name: 'Ledger Only', email: 'lonlysp@fids.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [lRole._id], assignedCompanies: [company._id], status: 'active' });
    spToken = generateToken({ ...u1.toObject(), roles: [spRole] });
    ledgerOnlyToken = generateToken({ ...u2.toObject(), roles: [lRole] });

    fpo = await Fpo.create({ fpoCode: 'FPO-SP-1', fpoName: 'SP Test FPO', registeredUnder: 'Companies Act, 2013', dateOfIncorporation: new Date('2023-01-01'), cinOrRegNo: 'U01400MP2023PTC077771', faceValuePerShare: 10, pan: 'AABCP1234A', tan: 'BPLP12345A', registeredAddress: 'Main', officeAddress: 'Main', communicationAddress: 'Main', country: 'India', state: 'Madhya Pradesh', district: 'Sagar', pinCode: '470226', mobile: '9800002222', officialEmail: 'fposp@fids.local', status: 'active' });
    village = await VillageMaster.create({ villageCode: 'VIL-0101', countryName: 'India', stateName: 'Madhya Pradesh', district: 'Sagar', tehsilName: 'Deori', blockName: 'Deori', villageName: 'Harrai', pinCode: '470226', fpoId: fpo._id, fpoCode: fpo.fpoCode, fpoName: fpo.fpoName, noOfMember: 12, totalProductionSpaceSqFt: 5200, totalPlacementCapacityBirds: 4800, status: 'active' });

    const grp = await AccountingGroup.create({ company: company._id, name: 'Sundry Creditors', nature: 'Liabilities', isPrimary: true });
    const ledger = await Ledger.create({ company: company._id, name: 'SP Ledger', group: grp._id, openingBalance: 0, openingBalanceType: 'Cr' });
    await TdsConfiguration.create({ company: company._id, documentNumber: 'TDS-SP1', ruleName: 'TDS 194Q', tdsAccount: ledger._id, tdsPayableLedger: ledger._id, tdsNature: '194Q', tdsPercentage: 0.1, effectiveFrom: new Date('2025-04-01'), thresholdAmount: 5000000, status: 'active' });
    await ServiceProviderProfile.syncIndexes();
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', () => { baseUrl = `http://127.0.0.1:${server.address().port}`; r(); }); });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  test('RBAC rejects 401/403 properly', async () => {
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/service-providers`)).status, 401);
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/service-providers`, { token: ledgerOnlyToken })).status, 403);
  });

  test('Creates Service Provider with Service Provider type, ACC-SPO-0001, auto-filled FPO/Village/Capacity', async () => {
    const res = await apiCall(baseUrl, `/api/companies/${company._id}/service-providers`, { method: 'POST', token: spToken, body: valid({ membersAssigned: 999 }) });
    assert.equal(res.status, 201);
    const sp = res.json.data;
    assert.equal(sp.accountType, 'Service Provider');
    assert.equal(sp.accountCode, 'ACC-SPO-0001');
    assert.equal(sp.fpoName, 'SP Test FPO');
    assert.equal(sp.villageName, 'Harrai');
    assert.equal(sp.membersAssigned, 12);
    assert.equal(sp.totalPlacementCapacity, 4800);
    createdId = sp._id;
  });

  test('One name fills both name columns; mandatory fields are checked', async () => {
    const url = `/api/companies/${company._id}/service-providers`;
    const unique = { spoCode: 'SPO-T-010', pan: 'ABCPZ1234D', aadhaarNumber: '234567890199', mobile: '9876543299' };
    const send = (body) => apiCall(baseUrl, url, { method: 'POST', token: spToken, body: valid({ ...unique, ...body }) });
    let res = await send({ accountName: ' ', serviceProviderName: undefined });
    assert.equal(res.status, 400);
    assert.equal(res.json.error.details.fieldErrors.accountName, 'Account Name / Service Provider Name is required.');
    res = await send({ fatherName: '', husbandName: '' });
    assert.equal(res.status, 400);
    assert.equal(res.json.error.details.fieldErrors.fatherName, "Father's / Husband's Name is required.");
    assert.equal((await send({ serviceProviderName: 'Somebody Else' })).status, 400);

    res = await send({ accountName: 'Sunita Verma', serviceProviderName: undefined, fatherName: 'Hari Verma', husbandName: '' });
    assert.equal(res.status, 201);
    const sp = await ServiceProviderProfile.findById(res.json.data._id).lean();
    assert.deepEqual([sp.accountName, sp.serviceProviderName, sp.fatherName, sp.husbandName], ['Sunita Verma', 'Sunita Verma', 'Hari Verma', '']);
    assert.equal(sp.billAllocationMethod, 'Against Bill');

    const renamed = await apiCall(baseUrl, `${url}/${sp._id}`, { method: 'PUT', token: spToken, body: { accountName: 'Sunita Devi' } });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.json));
    const after = await ServiceProviderProfile.findById(sp._id).lean();
    assert.deepEqual([after.accountName, after.serviceProviderName, after.accountCode], ['Sunita Devi', 'Sunita Devi', sp.accountCode]);
    await ServiceProviderProfile.deleteOne({ _id: sp._id });
  });

  test('An older profile with two different names keeps both when other details are edited', async () => {
    const id = new mongoose.Types.ObjectId(createdId);
    await ServiceProviderProfile.collection.updateOne({ _id: id }, { $set: { accountName: 'Kavita Y', billAllocationMethod: 'Agst Ref' } });
    const url = `/api/companies/${company._id}/service-providers`;
    const read = await apiCall(baseUrl, `${url}/${createdId}`, { token: spToken });
    assert.equal(read.status, 200);
    const edit = await apiCall(baseUrl, `${url}/${createdId}`, { method: 'PUT', token: spToken, body: { address: 'New Road, Harrai' } });
    assert.equal(edit.status, 200, JSON.stringify(edit.json));
    const sp = await ServiceProviderProfile.findById(id).lean();
    assert.deepEqual(
      [sp.accountName, sp.serviceProviderName, sp.fatherName, sp.husbandName, sp.address, sp.accountCode],
      ['Kavita Y', 'Kavita Yadav', 'Ramesh Yadav', 'Mohan Yadav', 'New Road, Harrai', 'ACC-SPO-0001']
    );
  });

  test('Rejects duplicate PAN/SPO/Aadhaar/Mobile and invalid TDS section', async () => {
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/service-providers`, { method: 'POST', token: spToken, body: valid() })).status, 409);
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/service-providers`, { method: 'POST', token: spToken, body: valid({ spoCode: 'SPO-T-002', pan: 'ZZZPY1234Z', aadhaarNumber: '999999999999', mobile: '9999999999', tdsSection: 'BAD' }) })).status, 400);
  });

  test('Active dropdown hides deactivated Service Provider', async () => {
    const d1 = await apiCall(baseUrl, `/api/companies/${company._id}/service-providers/dropdown?search=SPO-T-001`, { token: spToken });
    assert.equal(d1.json.data.serviceProviders.length, 1);
    await apiCall(baseUrl, `/api/companies/${company._id}/service-providers/${createdId}/status`, { method: 'PATCH', token: spToken });
    const d2 = await apiCall(baseUrl, `/api/companies/${company._id}/service-providers/dropdown`, { token: spToken });
    assert.equal(d2.json.data.serviceProviders.length, 0);
  });
});

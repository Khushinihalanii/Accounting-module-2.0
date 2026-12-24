import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import SundryCreditorProfile from '../src/models/SundryCreditorProfile.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_sc_profile_test';

function apiCall(baseUrl, path, { method = 'GET', token = '', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    const req = http.request(
      { hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`, method, headers },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode, text: raw });
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

describe('Sundry Creditor Profile – Backend API, Conditional Logic & RBAC', () => {
  let server;
  let baseUrl;
  let company;
  let otherCompany;
  let ledger;
  let otherLedger;
  let inactiveLedger;
  let tds;
  let adminToken;
  let noPermToken;
  let createdId;

  const validPayload = (overrides = {}) => ({
    partyType: 'Vendor / Supplier',
    accountSubType: 'Trade Creditor',
    accountName: 'Omega Feed Suppliers',
    fatherName: 'Ramesh Verma',
    pan: 'ABCPC1234F',
    aadhaarNumber: '987654321011',
    gstType: 'Regular',
    gstin: '23ABCPC1234F1Z5',
    msmeRegistered: true,
    msmeStatus: 'Small',
    msmeUdyamNumber: 'UDYAM-MP-01-0001234',
    address: 'Plot 10, Govindpura',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Bhopal',
    pinCode: '462023',
    contactPerson: 'Suresh Verma',
    mobile: '9826012345',
    email: 'omega@test.local',
    bankAccountName: 'Omega Feed Suppliers',
    bankAccountNumber: '12345678901234',
    bankIfscCode: 'SBIN0001234',
    bankBranch: 'SBI Govindpura',
    tdsApplicable: true,
    tdsConfigurationId: String(tds._id),
    profileMapping: 'Sundry Creditors',
    generalLedgerId: String(ledger._id),
    billAllocationMethod: 'Agst Ref',
    ...overrides,
  });

  before(async () => {
    process.env.MONGO_URI = TEST_DB_URI;
    if (mongoose.connection.readyState !== 0) await disconnectDB();
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    company = await Company.create({
      name: 'SC Test Co',
      mailingName: 'SC Test Co',
      email: 'sc@test.local',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    otherCompany = await Company.create({
      name: 'Other Co',
      mailingName: 'Other Co',
      email: 'other@test.local',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    const grp = await AccountingGroup.create({ company: company._id, name: 'Sundry Creditors', nature: 'Liabilities' });
    const otherGrp = await AccountingGroup.create({ company: otherCompany._id, name: 'Sundry Creditors', nature: 'Liabilities' });

    ledger = await Ledger.create({ company: company._id, name: 'Test Creditors GL', code: 'GL-SC-01', group: grp._id, isActive: true });
    inactiveLedger = await Ledger.create({ company: company._id, name: 'Inactive GL', code: 'GL-SC-02', group: grp._id, isActive: false });
    otherLedger = await Ledger.create({ company: otherCompany._id, name: 'Other Co GL', code: 'GL-OC-01', group: otherGrp._id, isActive: true });

    tds = await TdsConfiguration.create({
      company: company._id,
      documentNumber: 'TDS-SC-001',
      effectiveFrom: new Date('2026-04-01'),
      tdsNature: '194C - Contractors',
      ruleName: '194C Rule',
      tdsPercentage: 2,
      thresholdAmount: 30000,
      tdsAccount: ledger._id,
      tdsPayableLedger: ledger._id,
      status: 'active',
    });

    const adminRole = await Role.create({
      name: 'SC Admin',
      key: 'sc_admin',
      permissions: [
        'sundry_creditors.read',
        'sundry_creditors.create',
        'sundry_creditors.update',
        'sundry_creditors.disable',
      ],
      isSystem: false,
      status: 'active',
    });
    const noPermRole = await Role.create({
      name: 'No Perm SC',
      key: 'no_perm_sc',
      permissions: ['ledgers.read'],
      isSystem: false,
      status: 'active',
    });

    const adminUser = await User.create({
      name: 'SC Admin',
      email: 'scadmin@test.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [adminRole._id],
      assignedCompanies: [company._id],
      status: 'active',
    });
    const noPermUser = await User.create({
      name: 'No Perm SC',
      email: 'nopermsc@test.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [noPermRole._id],
      assignedCompanies: [company._id],
      status: 'active',
    });

    adminToken = generateToken({ ...adminUser.toObject(), roles: [adminRole] });
    noPermToken = generateToken({ ...noPermUser.toObject(), roles: [noPermRole] });
    await SundryCreditorProfile.syncIndexes();
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.db.dropDatabase();
      await disconnectDB();
    }
  });

  test('RBAC rejects unauthenticated (401), unauthorized (403), and cross-company (403)', async () => {
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors`)).status, 401);
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors`, { token: noPermToken })).status, 403);
    assert.equal((await apiCall(baseUrl, `/api/companies/${otherCompany._id}/sundry-creditors`, { token: adminToken })).status, 403);
  });

  test('Options API exposes centralized dropdowns and active company-scoped ledgers/TDS', async () => {
    const res = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors/options`, { token: adminToken });
    assert.equal(res.status, 200);
    const d = res.json.data;
    assert.equal(d.defaultAccountType, 'Creditor');
    assert.ok(d.partyTypes.includes('Vendor / Supplier'));
    assert.ok(d.accountSubTypes.includes('Trade Creditor'));
    assert.ok(d.gstTypes.includes('Regular'));
    assert.deepEqual(d.msmeStatuses, ['Micro', 'Small', 'Medium']);
    assert.deepEqual(d.billAllocationMethods, ['New Ref', 'Agst Ref', 'Advance', 'On Account']);
    assert.equal(d.ledgers.length, 1);
    assert.equal(d.ledgers[0].name, 'Test Creditors GL');
    assert.equal(d.tdsSections.length, 1);
  });

  test('Creates Sundry Creditor with auto-generated ACC-SCR-0001 ignoring tampered accountCode', async () => {
    const nextRes = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors/next-code`, { token: adminToken });
    assert.equal(nextRes.status, 200);
    assert.equal(nextRes.json.data.nextAccountCode, 'ACC-SCR-0001');

    const res = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors`, {
      method: 'POST',
      token: adminToken,
      body: validPayload({ accountCode: 'FAKE-9999' }),
    });
    assert.equal(res.status, 201);
    const c = res.json.data;
    createdId = c._id;
    assert.equal(c.accountType, 'Creditor');
    assert.equal(c.accountCode, 'ACC-SCR-0001');
    assert.equal(c.msmeRegistered, true);
    assert.equal(c.msmeStatus, 'Small');
    assert.equal(c.tdsSection, '194C - Contractors');
    assert.equal(c.generalLedgerId.name, 'Test Creditors GL');
    assert.ok(c.maskedPan.endsWith('234F'));
    assert.ok(c.maskedAadhaar.endsWith('1011'));
    assert.ok(c.maskedBankAccountNumber.endsWith('1234'));
  });

  test('Negative validations: PAN, Aadhaar, GST, MSME, TDS, IFSC, inactive & cross-company GL', async () => {
    const cases = [
      validPayload({ pan: 'BAD', mobile: '9826012001' }),
      validPayload({ pan: 'ABCPC2002F', aadhaarNumber: '123', mobile: '9826012002' }),
      validPayload({ pan: 'ABCPC2003F', gstType: 'Regular', gstin: '', mobile: '9826012003' }),
      validPayload({ pan: 'ABCPC2004F', gstType: 'Regular', gstin: 'BADGST', mobile: '9826012004' }),
      validPayload({ pan: 'ABCPC2005F', gstType: 'Unregistered', gstin: '', msmeRegistered: true, msmeStatus: '', msmeUdyamNumber: '', mobile: '9826012005' }),
      validPayload({ pan: 'ABCPC2006F', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: true, tdsConfigurationId: '', tdsSection: '', mobile: '9826012006' }),
      validPayload({ pan: 'ABCPC2007F', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: false, bankIfscCode: 'INVALID', mobile: '9826012007' }),
      validPayload({ pan: 'ABCPC2008F', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: false, generalLedgerId: String(inactiveLedger._id), mobile: '9826012008' }),
      validPayload({ pan: 'ABCPC2009F', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: false, generalLedgerId: String(otherLedger._id), mobile: '9826012009' }),
    ];
    for (const payload of cases) {
      const r = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors`, {
        method: 'POST',
        token: adminToken,
        body: payload,
      });
      assert.equal(r.status, 400, `Expected 400 for payload ${JSON.stringify({ pan: payload.pan })}, got ${r.status}`);
    }
  });

  test('Rejects duplicate PAN, Aadhaar, GSTIN, Mobile (409)', async () => {
    const dups = [
      validPayload({ aadhaarNumber: '', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: false, mobile: '9826090001' }), // dup PAN
      validPayload({ pan: 'ZZZPC1111Z', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: false, mobile: '9826090002' }), // dup Aadhaar
      validPayload({ pan: 'ZZZPC2222Z', aadhaarNumber: '', msmeRegistered: false, tdsApplicable: false, mobile: '9826090003' }), // dup GSTIN
      validPayload({ pan: 'ZZZPC3333Z', aadhaarNumber: '', gstType: 'Unregistered', gstin: '', msmeRegistered: false, tdsApplicable: false }), // dup Mobile
    ];
    for (const payload of dups) {
      const r = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors`, {
        method: 'POST',
        token: adminToken,
        body: payload,
      });
      assert.equal(r.status, 409);
    }
  });

  test('Update clears conditional MSME/TDS fields when toggled to No & status toggle hides from dropdown', async () => {
    const upd = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors/${createdId}`, {
      method: 'PUT',
      token: adminToken,
      body: { gstType: 'Unregistered', msmeRegistered: false, tdsApplicable: false },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.data.gstin, '');
    assert.equal(upd.json.data.msmeStatus, '');
    assert.equal(upd.json.data.msmeUdyamNumber, '');
    assert.equal(upd.json.data.tdsSection, '');

    const ddActive = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors/dropdown`, { token: adminToken });
    assert.equal(ddActive.status, 200);
    assert.equal(ddActive.json.data.sundryCreditors.length, 1);

    const tog = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors/${createdId}/status`, {
      method: 'PATCH',
      token: adminToken,
    });
    assert.equal(tog.status, 200);
    assert.equal(tog.json.data.status, 'Inactive');

    const ddAfter = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-creditors/dropdown`, { token: adminToken });
    assert.equal(ddAfter.status, 200);
    assert.equal(ddAfter.json.data.sundryCreditors.length, 0);
  });
});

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
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_sd_profile_test';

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

describe('Sundry Debtors Profile – Backend API, Validation & RBAC', () => {
  let server;
  let baseUrl;
  let company;
  let ledger;
  let tds;
  let adminToken;
  let noPermToken;
  let createdId;

  before(async () => {
    process.env.MONGO_URI = TEST_DB_URI;
    if (mongoose.connection.readyState !== 0) await disconnectDB();
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    company = await Company.create({
      name: 'SD Test Co',
      mailingName: 'SD Test Co',
      email: 'sd@test.local',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    const grp = await AccountingGroup.create({
      company: company._id,
      name: 'Sundry Debtors',
      nature: 'Assets',
    });

    ledger = await Ledger.create({
      company: company._id,
      name: 'Test Debtors GL',
      code: 'GL-SD-01',
      group: grp._id,
      isActive: true,
    });

    const tdsPayable = await Ledger.create({
      company: company._id,
      name: 'TDS Payable',
      code: 'TDS-PAY',
      group: grp._id,
      isActive: true,
    });

    tds = await TdsConfiguration.create({
      company: company._id,
      documentNumber: 'TDS-DOC-001',
      effectiveFrom: new Date('2026-04-01'),
      tdsNature: '194C - Contractors',
      ruleName: '194C Rule',
      tdsPercentage: 2,
      thresholdAmount: 30000,
      tdsAccount: tdsPayable._id,
      tdsPayableLedger: tdsPayable._id,
      status: 'active',
    });

    const adminRole = await Role.create({
      name: 'SD Admin',
      key: 'sd_admin',
      permissions: [
        'sundry_debtors.read',
        'sundry_debtors.create',
        'sundry_debtors.update',
        'sundry_debtors.disable',
      ],
      isSystem: false,
      status: 'active',
    });
    const noPermRole = await Role.create({
      name: 'No Perm SD',
      key: 'no_perm_sd',
      permissions: ['ledgers.read'],
      isSystem: false,
      status: 'active',
    });

    const adminUser = await User.create({
      name: 'SD Admin',
      email: 'sdadmin@test.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [adminRole._id],
      assignedCompanies: [company._id],
      status: 'active',
    });
    const noPermUser = await User.create({
      name: 'No Perm SD',
      email: 'noperm@test.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [noPermRole._id],
      assignedCompanies: [company._id],
      status: 'active',
    });

    adminToken = generateToken({ ...adminUser.toObject(), roles: [adminRole] });
    noPermToken = generateToken({ ...noPermUser.toObject(), roles: [noPermRole] });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.db.dropDatabase();
      await disconnectDB();
    }
  });

  test('RBAC rejects 401/403 properly', async () => {
    const r401 = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors`);
    assert.equal(r401.status, 401);

    const r403 = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors`, { token: noPermToken });
    assert.equal(r403.status, 403);
  });

  test('Creates Sundry Debtor with ACC-SDR-0001, Sundry Debtor type, GL mapping & TDS', async () => {
    const optRes = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors/options`, { token: adminToken });
    assert.equal(optRes.status, 200);
    assert.ok(optRes.json.data.ledgers.length >= 1);
    assert.deepEqual(optRes.json.data.billAllocationMethods, ['New Ref', 'Agst Ref', 'Advance', 'On Account']);

    const res = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors`, {
      method: 'POST',
      token: adminToken,
      body: {
        accountName: 'Alpha Traders',
        pan: 'ABCDE1234F',
        aadhaarNumber: '987654321012',
        gstin: '23ABCDE1234F1Z5',
        address: 'Plot 1, Bhopal',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Bhopal',
        pinCode: '462001',
        mobile: '9826099999',
        email: 'alpha@test.local',
        bankIfscCode: 'SBIN0001234',
        bankBranch: 'SBI Main',
        tdsApplicable: true,
        tdsConfigurationId: String(tds._id),
        generalLedgerId: String(ledger._id),
        billAllocationMethod: 'New Ref',
      },
    });
    assert.equal(res.status, 201);
    const d = res.json.data;
    createdId = d._id;
    assert.equal(d.accountType, 'Sundry Debtor');
    assert.equal(d.accountCode, 'ACC-SDR-0001');
    assert.equal(d.generalLedgerId.name, 'Test Debtors GL');
    assert.equal(d.tdsSection, '194C - Contractors');
  });

  test('Rejects duplicate PAN/Mobile and missing TDS Section when Yes', async () => {
    const dupRes = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors`, {
      method: 'POST',
      token: adminToken,
      body: {
        accountName: 'Beta Traders',
        pan: 'ABCDE1234F',
        address: 'Plot 2, Bhopal',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Bhopal',
        pinCode: '462001',
        mobile: '9826099998',
        tdsApplicable: false,
        generalLedgerId: String(ledger._id),
        billAllocationMethod: 'Agst Ref',
      },
    });
    assert.equal(dupRes.status, 409);

    const tdsRes = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors`, {
      method: 'POST',
      token: adminToken,
      body: {
        accountName: 'Gamma Traders',
        address: 'Plot 3, Bhopal',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Bhopal',
        pinCode: '462001',
        mobile: '9826099997',
        tdsApplicable: true,
        generalLedgerId: String(ledger._id),
        billAllocationMethod: 'On Account',
      },
    });
    assert.equal(tdsRes.status, 400);
  });

  test('Active dropdown hides deactivated Sundry Debtor', async () => {
    const togRes = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors/${createdId}/status`, {
      method: 'PATCH',
      token: adminToken,
    });
    assert.equal(togRes.status, 200);
    assert.equal(togRes.json.data.status, 'Inactive');

    const ddRes = await apiCall(baseUrl, `/api/companies/${company._id}/sundry-debtors/dropdown`, { token: adminToken });
    assert.equal(ddRes.status, 200);
    assert.equal(ddRes.json.data.sundryDebtors.length, 0);
  });
});

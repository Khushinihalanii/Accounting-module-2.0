import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import ItemCategory from '../src/models/ItemCategory.js';
import StockItem from '../src/models/StockItem.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import Vendor from '../src/models/Vendor.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_supplier_profile_test';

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

describe('Supplier Profile – Backend API, Conditional Validation & RBAC', () => {
  let server, baseUrl, company, supToken, ledgerOnlyToken, ledger, cat, item, createdId;

  const valid = (overrides = {}) => ({
    supplierCategory: 'Feed Supplier',
    vendorName: 'Test Feed Supplier',
    pan: 'ABCPS1234D',
    aadhaarNumber: '234567890123',
    gstRegistrationType: 'Regular',
    gstin: '23ABCPS1234D1Z5',
    msmeRegistered: true,
    msmeStatus: 'Small',
    msmeUdyamNumber: 'UDYAM-MP-01-0001234',
    address: 'Industrial Area, Bhopal',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Bhopal',
    pinCode: '462001',
    contactPerson: 'Raj Kumar',
    mobile: '9876543210',
    email: 'sup@fids.local',
    accountHolderName: 'Test Feed Supplier',
    accountNumber: '12345678901234',
    ifscCode: 'SBIN0001234',
    bankName: 'State Bank of India',
    bankBranch: 'Bhopal Main',
    tdsApplicable: true,
    tdsSection: '194Q',
    mappedLedgerIds: [String(ledger._id)],
    mappedStockCategoryIds: [String(cat._id)],
    mappedStockItemIds: [String(item._id)],
    billAllocationMethod: 'Agst Ref',
    ...overrides,
  });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    company = await Company.create({ name: 'Sup Test Co', code: 'SUPT', address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    const supRole = await Role.create({ key: 'sup_admin_t', name: 'SUP_ADMIN_T', permissions: ['suppliers.read', 'suppliers.create', 'suppliers.update', 'suppliers.delete'], isSystem: false, status: 'active' });
    const lRole = await Role.create({ key: 'l_only_s', name: 'L_ONLY_S', permissions: ['ledgers.read'], isSystem: false, status: 'active' });
    const u1 = await User.create({ name: 'Sup Admin', email: 'supadmin@fids.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [supRole._id], assignedCompanies: [company._id], status: 'active' });
    const u2 = await User.create({ name: 'Ledger Only', email: 'lonlys@fids.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [lRole._id], assignedCompanies: [company._id], status: 'active' });
    supToken = generateToken({ ...u1.toObject(), roles: [supRole] });
    ledgerOnlyToken = generateToken({ ...u2.toObject(), roles: [lRole] });

    const grp = await AccountingGroup.create({ company: company._id, name: 'Sundry Creditors', nature: 'Liabilities', isPrimary: true });
    ledger = await Ledger.create({ company: company._id, name: 'Supplier Ledger', group: grp._id, openingBalance: 0, openingBalanceType: 'Cr' });
    cat = await ItemCategory.create({ company: company._id, name: 'Feed', code: 'FD', status: 'active' });
    item = await StockItem.create({ company: company._id, name: 'Starter Feed', code: 'SF-1', category: cat._id, status: 'active' });
    await TdsConfiguration.create({ company: company._id, documentNumber: 'TDS-S1', ruleName: 'TDS 194Q', tdsAccount: ledger._id, tdsPayableLedger: ledger._id, tdsNature: '194Q', tdsPercentage: 0.1, effectiveFrom: new Date('2025-04-01'), thresholdAmount: 5000000, status: 'active' });
    await Vendor.syncIndexes();
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', () => { baseUrl = `http://127.0.0.1:${server.address().port}`; r(); }); });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  test('RBAC: blocks unauthenticated (401) and Ledger-only role (403) on Supplier Profile CRUD', async () => {
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`)).status, 401);
    assert.equal((await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`, { token: ledgerOnlyToken })).status, 403);
  });

  test('Auto-generates ACC-SUP-0001 and creates valid Supplier Profile', async () => {
    const prev = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/next-accounting-code`, { token: supToken });
    assert.equal(prev.status, 200);
    assert.equal(prev.json.data.nextAccountingCode, 'ACC-SUP-0001');

    const res = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`, { method: 'POST', token: supToken, body: valid() });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.accountingCode, 'ACC-SUP-0001');
    assert.equal(res.json.data.accountType, 'Supplier');
    createdId = res.json.data._id;
  });

  test('Validates GST, MSME, TDS conditional rules and duplicate PAN (409)', async () => {
    const badGst = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`, { method: 'POST', token: supToken, body: valid({ pan: 'ZZZPS1234Z', gstRegistrationType: 'Regular', gstin: '' }) });
    assert.equal(badGst.status, 400);
    const badMsme = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`, { method: 'POST', token: supToken, body: valid({ pan: 'ZZZPS1234Y', msmeRegistered: true, msmeUdyamNumber: '' }) });
    assert.equal(badMsme.status, 400);
    const badTds = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`, { method: 'POST', token: supToken, body: valid({ pan: 'ZZZPS1234X', tdsApplicable: true, tdsSection: 'BAD_999' }) });
    assert.equal(badTds.status, 400);
    const dupPan = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles`, { method: 'POST', token: supToken, body: valid() });
    assert.equal(dupPan.status, 409);
  });

  test('Dropdown API returns only active suppliers and status toggle hides inactive suppliers', async () => {
    const dd1 = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/dropdown?search=ACC-SUP-0001`, { token: supToken });
    assert.equal(dd1.status, 200);
    assert.equal(dd1.json.data.suppliers.length, 1);

    await apiCall(baseUrl, `/api/companies/${company._id}/vendors/supplier-profiles/${createdId}/status`, { method: 'PATCH', token: supToken });
    const dd2 = await apiCall(baseUrl, `/api/companies/${company._id}/vendors/dropdown`, { token: supToken });
    assert.equal(dd2.json.data.suppliers.length, 0);
  });

  test('Rejects invalid Bank Account Name, Number & Bank Name on POST/PUT/PATCH and preserves leading zeros', async () => {
    const base = `/api/companies/${company._id}/vendors/supplier-profiles`;

    // Invalid Bank Account Name cases
    for (const badHolder of ['nidhidhote9@gmail.com', '@@@###', '123456789', 'Nidhi@2003']) {
      const r = await apiCall(baseUrl, base, {
        method: 'POST',
        token: supToken,
        body: valid({ pan: 'BNKPA1111A', mobile: '9826055001', accountHolderName: badHolder }),
      });
      assert.equal(r.status, 400, `Expected 400 for accountHolderName="${badHolder}", got ${r.status}`);
      assert.equal(r.json.error.details.fieldErrors.accountHolderName, 'Enter a valid bank account holder name.');
    }

    // Invalid Bank Account Number cases (incl. empty, <6, >18, alpha, special chars, JS Number coercion)
    for (const badNum of ['', '12345', '1234567890123456789', 'Nidhi2003', 'Nidhi@2003', 'ABC123456', '1234@5678', 'ACCOUNT123', 1234567890]) {
      const r = await apiCall(baseUrl, base, {
        method: 'POST',
        token: supToken,
        body: valid({ pan: 'BNKPB2222B', mobile: '9826055002', accountNumber: badNum }),
      });
      assert.equal(r.status, 400, `Expected 400 for accountNumber=${JSON.stringify(badNum)}, got ${r.status}`);
      assert.ok(r.json.error.details.fieldErrors.accountNumber);
    }

    // Invalid Bank Name cases
    for (const badBank of ['bank@gmail.com', '@@@###', '1234567']) {
      const r = await apiCall(baseUrl, base, {
        method: 'POST',
        token: supToken,
        body: valid({ pan: 'BNKPC3333C', mobile: '9826055003', bankName: badBank }),
      });
      assert.equal(r.status, 400, `Expected 400 for bankName="${badBank}", got ${r.status}`);
      assert.equal(r.json.error.details.fieldErrors.bankName, 'Enter a valid bank name.');
    }

    // Valid Unicode name, company name, leading-zero string account number (6..18 digits)
    const okRes = await apiCall(baseUrl, base, {
      method: 'POST',
      token: supToken,
      body: valid({
        pan: 'BNKPD4444D',
        mobile: '9826055004',
        accountHolderName: 'Nidhi Dhote',
        accountNumber: '001234567890',
        bankName: 'State Bank of India',
      }),
    });
    assert.equal(okRes.status, 201);
    assert.equal(okRes.json.data.accountNumber, '001234567890');
    assert.equal(typeof okRes.json.data.accountNumber, 'string');

    const okUnicode = await apiCall(baseUrl, base, {
      method: 'POST',
      token: supToken,
      body: valid({
        pan: 'BNKPE5555E',
        mobile: '9826055005',
        accountHolderName: 'निधि ढोते & Traders',
        accountNumber: '123456',
        bankName: 'HDFC Bank Ltd.',
      }),
    });
    assert.equal(okUnicode.status, 201);

    // PUT & PATCH bypass checks against created valid record
    const targetId = okRes.json.data._id;
    const badPut = await apiCall(baseUrl, `${base}/${targetId}`, {
      method: 'PUT',
      token: supToken,
      body: { accountNumber: 'ABC123456' },
    });
    assert.equal(badPut.status, 400);

    const badPatch = await apiCall(baseUrl, `${base}/${targetId}`, {
      method: 'PATCH',
      token: supToken,
      body: { accountHolderName: 'nidhidhote9@gmail.com' },
    });
    assert.equal(badPatch.status, 400);

    // Confirm invalid update did NOT mutate stored DB record
    const check = await apiCall(baseUrl, `${base}/${targetId}`, { token: supToken });
    assert.equal(check.status, 200);
    assert.equal(check.json.data.accountHolderName, 'Nidhi Dhote');
    assert.equal(check.json.data.accountNumber, '001234567890');
  });
});

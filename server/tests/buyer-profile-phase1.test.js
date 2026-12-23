import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Fpo from '../src/models/Fpo.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import ItemCategory from '../src/models/ItemCategory.js';
import StockItem from '../src/models/StockItem.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import Customer from '../src/models/Customer.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_buyer_phase1_test';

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

describe('Buyer Profile – Phase 1 Backend Schema, APIs, Accounting Code & RBAC', () => {
  let server;
  let baseUrl;
  let companyA;
  let companyB;
  let buyerAdminToken;
  let approverToken;
  let ledgerOnlyToken;
  let fpo;
  let ledgerA;
  let ledgerB;
  let catA;
  let catOther;
  let itemA;
  let itemMismatch;
  let createdBuyerId;

  function makeValidPayload(overrides = {}) {
    return {
      accountSubType: 'Regular',
      mappingType: 'Both',
      mappedFpoIds: [String(fpo._id)],
      customerName: 'Narmada Poultry Buyer',
      fatherName: 'Ram Singh',
      pan: 'ABCPB1234D',
      aadhaarNumber: '234567890123',
      gstin: '23ABCPB1234D1Z5',
      address: '101 Market Yard, Bhopal',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Bhopal',
      pinCode: '462001',
      contactPerson: 'Suresh Kumar',
      mobile: '9876543210',
      email: 'buyer1@fids.local',
      accountHolderName: 'Narmada Poultry Buyer',
      accountNumber: '12345678901234',
      ifscCode: 'SBIN0001234',
      bankName: 'State Bank of India',
      bankBranch: 'Bhopal Main',
      creditLimitProvided: true,
      creditLimit: 500000,
      creditLimitSection: 'Standard Trade Credit',
      avgDailyListingKg: 1200,
      avgDailyTurnover: 150000,
      agreementSigned: true,
      agreementDate: '2026-01-10',
      agreementPeriodMonths: 12,
      securityChequeCollected: true,
      securityCheques: [
        {
          chequeNumber: 'CHQ-10001',
          bankName: 'State Bank of India',
          branch: 'Bhopal Main',
          chequeDate: '2026-01-12',
          amount: 100000,
          status: 'Held',
        },
      ],
      tdsApplicable: true,
      tcsApplicable: true,
      tdsSection: '194Q',
      tcsSection: '206C(1H)',
      mappedLedgerIds: [String(ledgerA._id)],
      mappedStockCategoryIds: [String(catA._id)],
      mappedStockItemIds: [String(itemA._id)],
      billAllocationMethod: 'Agst Ref',
      ...overrides,
    };
  }

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    companyA = await Company.create({
      name: 'Buyer Test Co A',
      code: 'BUYA',
      address: 'Bhopal',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      pincode: '462001',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    companyB = await Company.create({
      name: 'Buyer Test Co B',
      code: 'BUYB',
      address: 'Indore',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Indore',
      pincode: '452001',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    const buyerAdminRole = await Role.create({
      key: 'buyer_admin_t',
      name: 'BUYER_ADMIN_T',
      permissions: ['buyers.read', 'buyers.create', 'buyers.update', 'buyers.delete'],
      isSystem: false,
      status: 'active',
    });
    const approverRole = await Role.create({
      key: 'buyer_approver_t',
      name: 'BUYER_APPROVER_T',
      permissions: ['buyers.read', 'buyers.approve_credit'],
      isSystem: false,
      status: 'active',
    });
    const ledgerOnlyRole = await Role.create({
      key: 'ledger_only_b',
      name: 'LEDGER_ONLY_B',
      permissions: ['ledgers.read', 'ledgers.create'],
      isSystem: false,
      status: 'active',
    });

    const uAdmin = await User.create({
      name: 'Buyer Admin',
      email: 'badmin@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [buyerAdminRole._id],
      assignedCompanies: [companyA._id],
      status: 'active',
    });
    const uApprover = await User.create({
      name: 'Credit Approver',
      email: 'bapprover@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [approverRole._id],
      assignedCompanies: [companyA._id],
      status: 'active',
    });
    const uLedger = await User.create({
      name: 'Ledger Only',
      email: 'bledger@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [ledgerOnlyRole._id],
      assignedCompanies: [companyA._id],
      status: 'active',
    });

    buyerAdminToken = generateToken({ ...uAdmin.toObject(), roles: [buyerAdminRole] });
    approverToken = generateToken({ ...uApprover.toObject(), roles: [approverRole] });
    ledgerOnlyToken = generateToken({ ...uLedger.toObject(), roles: [ledgerOnlyRole] });

    fpo = await Fpo.create({
      fpoCode: 'FPO-BP-001',
      fpoName: 'Buyer Test FPO',
      registeredUnder: 'Companies Act, 2013',
      dateOfIncorporation: new Date('2023-01-01'),
      cinOrRegNo: 'U01400MP2023PTC088881',
      faceValuePerShare: 10,
      pan: 'AABCF1234A',
      tan: 'BPLF12345A',
      registeredAddress: 'Main Road',
      officeAddress: 'Main Road',
      communicationAddress: 'Main Road',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Bhopal',
      pinCode: '462001',
      mobile: '9800001111',
      officialEmail: 'fpobp@fids.local',
      status: 'active',
    });

    const grpA = await AccountingGroup.create({ company: companyA._id, name: 'Sundry Debtors', nature: 'Assets', isPrimary: true });
    const grpB = await AccountingGroup.create({ company: companyB._id, name: 'Sundry Debtors', nature: 'Assets', isPrimary: true });
    ledgerA = await Ledger.create({ company: companyA._id, name: 'Buyer Ledger A', group: grpA._id, openingBalance: 0, openingBalanceType: 'Dr' });
    ledgerB = await Ledger.create({ company: companyB._id, name: 'Buyer Ledger B', group: grpB._id, openingBalance: 0, openingBalanceType: 'Dr' });

    catA = await ItemCategory.create({ company: companyA._id, name: 'Live Birds', code: 'LB', status: 'active' });
    catOther = await ItemCategory.create({ company: companyA._id, name: 'Feed', code: 'FD', status: 'active' });
    itemA = await StockItem.create({ company: companyA._id, name: 'Broiler Bird', code: 'BR-01', category: catA._id, status: 'active' });
    itemMismatch = await StockItem.create({ company: companyA._id, name: 'Starter Feed', code: 'FD-01', category: catOther._id, status: 'active' });

    await TdsConfiguration.create({
      company: companyA._id,
      documentNumber: 'TDS-194Q-01',
      ruleName: 'Purchase TDS 194Q',
      tdsAccount: ledgerA._id,
      tdsPayableLedger: ledgerA._id,
      tdsNature: '194Q',
      tdsPercentage: 0.1,
      effectiveFrom: new Date('2025-04-01'),
      thresholdAmount: 5000000,
      status: 'active',
    });

    await Customer.syncIndexes();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  test('RBAC: rejects unauthenticated (401) and Ledger-only role (403)', async () => {
    const noAuth = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles`);
    assert.equal(noAuth.status, 401);

    const ledgerDenied = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles`, { token: ledgerOnlyToken });
    assert.equal(ledgerDenied.status, 403);
  });

  test('Next Accounting Code preview returns ACC-BUY-0001 and creates valid Buyer Profile', async () => {
    const preview = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/next-accounting-code`, { token: buyerAdminToken });
    assert.equal(preview.status, 200);
    assert.equal(preview.json.data.nextAccountingCode, 'ACC-BUY-0001');

    const res = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles`, {
      method: 'POST',
      token: buyerAdminToken,
      body: makeValidPayload({ creditLimitApprovalStatus: 'Approved' }), // Should be ignored!
    });
    assert.equal(res.status, 201);
    const b = res.json.data;
    assert.equal(b.accountType, 'Buyer');
    assert.equal(b.accountingCode, 'ACC-BUY-0001');
    assert.ok(b.customerCode);
    assert.equal(b.creditLimitApprovalStatus, 'Pending'); // Never trusts frontend approval
    createdBuyerId = b._id;
  });

  test('Rejects missing mandatory fields and invalid PAN/Aadhaar/Mobile/PIN/IFSC', async () => {
    const checks = [
      [{ customerName: '' }, 'customerName'],
      [{ pan: 'BADPAN' }, 'pan'],
      [{ aadhaarNumber: '1234' }, 'aadhaarNumber'],
      [{ mobile: '12345' }, 'mobile'],
      [{ pinCode: '12AB' }, 'pinCode'],
      [{ ifscCode: 'BADIFSC' }, 'ifscCode'],
      [{ creditLimitProvided: true, creditLimit: -10 }, 'creditLimit'],
      [{ agreementSigned: true, agreementDate: '', agreementPeriodMonths: 0 }, 'agreementDate'],
      [{ securityChequeCollected: true, securityCheques: [] }, 'securityCheques'],
      [{ tdsApplicable: true, tdsSection: 'MISSING_999' }, 'tdsSection'],
      [{ tcsApplicable: true, tcsSection: '' }, 'tcsSection'],
      [{ mappedFpoIds: ['bad-id'] }, 'mappedFpoIds'],
      [{ mappedLedgerIds: [String(ledgerB._id)] }, 'mappedLedgerIds'],
      [{ mappedStockCategoryIds: [String(new mongoose.Types.ObjectId())] }, 'mappedStockCategoryIds'],
      [{ mappedStockItemIds: [String(itemMismatch._id)] }, 'mappedStockItemIds'],
      [{ billAllocationMethod: 'INVALID' }, 'billAllocationMethod'],
    ];

    for (const [override, field] of checks) {
      const r = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles`, {
        method: 'POST',
        token: buyerAdminToken,
        body: makeValidPayload({ pan: 'ZZZPB1234Z', ...override }),
      });
      assert.equal(r.status, 400, `Expected 400 for ${field}, got ${r.status}`);
      assert.ok(r.json.error?.details?.fieldErrors?.[field], `Missing fieldError for ${field}`);
    }
  });

  test('Duplicate PAN within company returns 409', async () => {
    const dup = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles`, {
      method: 'POST',
      token: buyerAdminToken,
      body: makeValidPayload(),
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error?.code, 'DUPLICATE_BUYER_PAN');
  });

  test('Credit limit approval requires buyers.approve_credit', async () => {
    const denied = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles/${createdBuyerId}/credit-approval`, {
      method: 'PATCH',
      token: buyerAdminToken,
      body: { decision: 'Approved' },
    });
    assert.equal(denied.status, 403);

    const ok = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles/${createdBuyerId}/credit-approval`, {
      method: 'PATCH',
      token: approverToken,
      body: { decision: 'Approved' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.data.creditLimitApprovalStatus, 'Approved');
  });

  test('Legacy Customer compatibility, customerCode preservation, IFSC validation, and safe deletion', async () => {
    const legacy = await Customer.create({
      companyId: companyA._id,
      customerCode: 'CUST-LEGACY-1',
      customerName: 'Legacy Customer Co',
      city: 'Sagar',
      status: 'Active',
    });
    assert.equal(legacy.customerCode, 'CUST-LEGACY-1');
    assert.equal(legacy.accountType, 'Buyer');

    const badIfsc = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/ifsc/INVALID`, { token: buyerAdminToken });
    assert.equal(badIfsc.status, 400);

    // Prevent deleting parent main buyer when sub-buyer exists
    const sub = await Customer.create({
      companyId: companyA._id,
      customerCode: 'CUST-SUB-1',
      customerName: 'Sub Buyer 1',
      mainBuyerId: createdBuyerId,
      status: 'Active',
    });
    const blocked = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles/${createdBuyerId}`, {
      method: 'DELETE',
      token: buyerAdminToken,
    });
    assert.equal(blocked.status, 409);

    await Customer.deleteOne({ _id: sub._id });
    const delOk = await apiCall(baseUrl, `/api/companies/${companyA._id}/customers/buyer-profiles/${createdBuyerId}`, {
      method: 'DELETE',
      token: buyerAdminToken,
    });
    assert.equal(delOk.status, 200);
    // Mapped FPO/Ledger/Category/Item remain intact
    assert.ok(await Fpo.exists({ _id: fpo._id }));
    assert.ok(await Ledger.exists({ _id: ledgerA._id }));
  });
});

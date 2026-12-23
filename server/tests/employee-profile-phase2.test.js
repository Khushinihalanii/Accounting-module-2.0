import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import Employee from '../src/models/Employee.js';
import EmployeeFinancialProfile from '../src/models/EmployeeFinancialProfile.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_emp_phase2_test';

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

function makeValidEmployeePayload(overrides = {}) {
  return {
    accountType: 'Employee',
    employeeSubType: 'Employee',
    fullName: 'Ramesh Verma',
    fatherOrSpouseName: 'Suresh Verma',
    dateOfBirth: '1991-04-12',
    joiningDate: '2022-01-01',
    dateOfAppointment: '2022-01-01',
    designation: 'Senior Accountant',
    workLocation: 'Office',
    pan: 'ABCPV1234D',
    aadhaarNumber: '234567890123',
    uan: '100200300501',
    permanentAddress: '12 Main Road, Bhopal',
    communicationAddress: '12 Main Road, Bhopal',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Bhopal',
    pincode: '462001',
    mobile: '9876543201',
    officialEmail: 'ramesh.emp2@fids.local',
    personalEmail: 'ramesh.personal@gmail.com',
    maritalStatus: 'Married',
    marriageAnniversary: '2018-02-10',
    familyDetails: {
      child1Name: 'Aarav',
      motherName: 'Geeta Verma',
      fatherName: 'Suresh Verma',
      familyContactNumber: '9876543202',
    },
    bankAccountNumber: '11223344556677',
    bankIfscCode: 'SBIN0001234',
    bankName: 'State Bank of India',
    bankBranch: 'Bhopal Main',
    nomineeDetails: {
      name: 'Anita Verma',
      relationship: 'Spouse',
      aadhaarNumber: '345678901234',
      bankIfscCode: 'HDFC0001234',
    },
    tdsApplicable: true,
    tdsSection: '192',
    billAllocationMethod: 'Agst Ref',
    ...overrides,
  };
}

describe('Employee Profile – Phase 2 Backend API, Validation & RBAC Tests', () => {
  let server;
  let baseUrl;
  let company;
  let empAdminToken;
  let ledgerOnlyToken;
  let createdEmpId;

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    company = await Company.create({
      name: 'Phase 2 Employee Test Co',
      code: 'P2EMP',
      address: 'Bhopal',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      pincode: '462001',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    const empRole = await Role.create({
      key: 'emp_p2_admin',
      name: 'EMP_P2_ADMIN',
      permissions: ['employees.read', 'employees.create', 'employees.update', 'employees.delete'],
      isSystem: false,
      status: 'active',
    });

    const ledgerOnlyRole = await Role.create({
      key: 'ledger_only_p2',
      name: 'LEDGER_ONLY_P2',
      permissions: ['ledgers.read', 'ledgers.create', 'ledgers.update', 'ledgers.delete'],
      isSystem: false,
      status: 'active',
    });

    const empUser = await User.create({
      name: 'Emp Admin',
      email: 'emp-admin-p2@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [empRole._id],
      assignedCompanies: [company._id],
      status: 'active',
    });

    const ledgerUser = await User.create({
      name: 'Ledger Only',
      email: 'ledger-only-p2@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [ledgerOnlyRole._id],
      assignedCompanies: [company._id],
      status: 'active',
    });

    empAdminToken = generateToken({ ...empUser.toObject(), roles: [empRole] });
    ledgerOnlyToken = generateToken({ ...ledgerUser.toObject(), roles: [ledgerOnlyRole] });

    const group = await AccountingGroup.create({
      company: company._id,
      name: 'Duties & Taxes',
      nature: 'Liabilities',
      isPrimary: true,
    });
    const tdsLedger = await Ledger.create({
      company: company._id,
      name: 'TDS Payable 192',
      group: group._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    await TdsConfiguration.create({
      company: company._id,
      documentNumber: 'TDS-192-01',
      ruleName: 'Salary TDS 192',
      tdsAccount: tdsLedger._id,
      tdsPayableLedger: tdsLedger._id,
      tdsNature: '192',
      tdsPercentage: 10,
      effectiveFrom: new Date('2025-04-01'),
      thresholdAmount: 250000,
      status: 'active',
    });

    await Employee.syncIndexes();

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
    const noAuth = await apiCall(baseUrl, `/api/companies/${company._id}/employees`);
    assert.equal(noAuth.status, 401);

    const ledgerForbidden = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      token: ledgerOnlyToken,
    });
    assert.equal(ledgerForbidden.status, 403);

    const fpForbidden = await apiCall(baseUrl, `/api/companies/${company._id}/employee-financial-profiles`, {
      token: ledgerOnlyToken,
    });
    assert.equal(fpForbidden.status, 403);
  });

  test('Validates mandatory & conditional fields (Marriage Anniversary, TDS Section, Dates, Bill Allocation)', async () => {
    const missingRes = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      method: 'POST',
      token: empAdminToken,
      body: { fullName: 'Incomplete Emp' },
    });
    assert.equal(missingRes.status, 400);
    assert.ok(missingRes.json.error?.details?.fieldErrors?.pan);
    assert.ok(missingRes.json.error?.details?.fieldErrors?.aadhaarNumber);
    assert.ok(missingRes.json.error?.details?.fieldErrors?.billAllocationMethod);

    // Married without Marriage Anniversary
    const marriedRes = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      method: 'POST',
      token: empAdminToken,
      body: makeValidEmployeePayload({ marriageAnniversary: '' }),
    });
    assert.equal(marriedRes.status, 400);
    assert.ok(marriedRes.json.error?.details?.fieldErrors?.marriageAnniversary);

    // TDS Applicable Yes with invalid/missing section
    const badTdsRes = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      method: 'POST',
      token: empAdminToken,
      body: makeValidEmployeePayload({ tdsApplicable: true, tdsSection: 'INVALID_999' }),
    });
    assert.equal(badTdsRes.status, 400);
    assert.ok(badTdsRes.json.error?.details?.fieldErrors?.tdsSection);

    // Invalid Bill Allocation Method
    const badBillRes = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      method: 'POST',
      token: empAdminToken,
      body: makeValidEmployeePayload({ billAllocationMethod: 'InvalidMethod' }),
    });
    assert.equal(badBillRes.status, 400);
    assert.ok(badBillRes.json.error?.details?.fieldErrors?.billAllocationMethod);

    // Leaving before Joining
    const badDatesRes = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      method: 'POST',
      token: empAdminToken,
      body: makeValidEmployeePayload({ joiningDate: '2024-01-01', dateOfLeaving: '2023-01-01' }),
    });
    assert.equal(badDatesRes.status, 400);
    assert.ok(badDatesRes.json.error?.details?.fieldErrors?.dateOfLeaving);
  });

  test('Creates employee with auto-generated employeeCode + ACC-EMP-0001 and computed yearsWorked', async () => {
    const res = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
      method: 'POST',
      token: empAdminToken,
      body: makeValidEmployeePayload({ yearsWorked: 99.99 }),
    });
    assert.equal(res.status, 201);
    const emp = res.json.data;
    assert.equal(emp.accountingCode, 'ACC-EMP-0001');
    assert.ok(emp.employeeCode.includes('EMP-001'));
    assert.equal(emp.bankAccountName, 'Ramesh Verma');
    assert.ok(emp.yearsWorked > 3 && emp.yearsWorked < 10, `Expected real calculated yearsWorked, got ${emp.yearsWorked}`);
    createdEmpId = emp._id;
  });

  test('Prevents duplicate PAN, Aadhaar, UAN, Official Email, and Mobile (409)', async () => {
    const cases = [
      { pan: 'ABCPV1234D', aadhaarNumber: '999999999901', uan: '999999999901', officialEmail: 'd1@fids.local', mobile: '9999999901' },
      { pan: 'ZZZPV1234Z', aadhaarNumber: '234567890123', uan: '999999999902', officialEmail: 'd2@fids.local', mobile: '9999999902' },
      { pan: 'ZZZPV1234Y', aadhaarNumber: '999999999903', uan: '100200300501', officialEmail: 'd3@fids.local', mobile: '9999999903' },
      { pan: 'ZZZPV1234X', aadhaarNumber: '999999999904', uan: '999999999904', officialEmail: 'RAMESH.EMP2@FIDS.LOCAL', mobile: '9999999904' },
      { pan: 'ZZZPV1234W', aadhaarNumber: '999999999905', uan: '999999999905', officialEmail: 'd5@fids.local', mobile: '9876543201' },
    ];

    for (const override of cases) {
      const r = await apiCall(baseUrl, `/api/companies/${company._id}/employees`, {
        method: 'POST',
        token: empAdminToken,
        body: makeValidEmployeePayload(override),
      });
      assert.equal(r.status, 409, `Expected 409 for duplicate ${JSON.stringify(override)}, got ${r.status}`);
      assert.equal(r.json.error?.code, 'DUPLICATE_EMPLOYEE_FIELD');
    }
  });

  test('IFSC lookup validates format safely and TDS sections endpoint works', async () => {
    const badIfsc = await apiCall(baseUrl, `/api/companies/${company._id}/employees/ifsc/INVALID`, {
      token: empAdminToken,
    });
    assert.equal(badIfsc.status, 400);
    assert.equal(badIfsc.json.error?.code, 'INVALID_IFSC');

    const tdsRes = await apiCall(baseUrl, `/api/companies/${company._id}/employees/tds-sections`, {
      token: empAdminToken,
    });
    assert.equal(tdsRes.status, 200);
    assert.equal(tdsRes.json.data.sections.length, 1);
    assert.equal(tdsRes.json.data.sections[0].tdsNature, '192');
  });

  test('Prevents deleting Employee when linked EmployeeFinancialProfile exists (409)', async () => {
    await EmployeeFinancialProfile.create({
      companyId: company._id,
      employeeId: createdEmpId,
      profileCode: 'EMP-FIN-0001',
      effectiveFrom: new Date('2025-04-01'),
      status: 'Active',
    });

    const delBlocked = await apiCall(baseUrl, `/api/companies/${company._id}/employees/${createdEmpId}`, {
      method: 'DELETE',
      token: empAdminToken,
    });
    assert.equal(delBlocked.status, 409);
    assert.equal(delBlocked.json.error?.code, 'EMPLOYEE_HAS_FINANCIAL_PROFILE');

    await EmployeeFinancialProfile.deleteMany({ employeeId: createdEmpId });

    const delOk = await apiCall(baseUrl, `/api/companies/${company._id}/employees/${createdEmpId}`, {
      method: 'DELETE',
      token: empAdminToken,
    });
    assert.equal(delOk.status, 200);
  });
});

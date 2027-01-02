import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Employee from '../src/models/Employee.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_emp_doa_nominee_test';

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

let n = 0;
/** A complete employee without Date of Appointment and without a nominee phone number. */
function employee(overrides = {}, nominee = {}) {
  n += 1;
  const two = String(n).padStart(2, '0');
  return {
    accountType: 'Employee',
    employeeSubType: 'Employee',
    fullName: `Test Employee ${two}`,
    fatherOrSpouseName: 'Parent',
    dateOfBirth: '1991-04-12',
    joiningDate: '2022-01-01',
    designation: 'Clerk',
    workLocation: 'Office',
    pan: `ABCPV12${two}D`,
    aadhaarNumber: `2345678901${two}`,
    permanentAddress: '12 Main Road',
    communicationAddress: '12 Main Road',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Bhopal',
    pincode: '462001',
    mobile: `98765432${two}`,
    bankAccountNumber: '11223344556677',
    bankIfscCode: 'SBIN0001234',
    nomineeDetails: { name: 'Nominee', relationship: 'Spouse', aadhaarNumber: '345678901234', ...nominee },
    tdsApplicable: false,
    billAllocationMethod: 'Agst Ref',
    ...overrides,
  };
}

describe('Employee Master - Date of Appointment and Nominee Phone Number', () => {
  let server; let baseUrl; let token; let url;
  const saved = (r) => r.json.data || r.json.employee || r.json;
  const create = (body) => apiCall(baseUrl, url, { method: 'POST', token, body });
  const update = (id, body) => apiCall(baseUrl, `${url}/${id}`, { method: 'PUT', token, body });
  const inDb = (id) => Employee.collection.findOne({ _id: new mongoose.Types.ObjectId(String(id)) });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    const company = await Company.create({
      name: 'DOA Test Co', code: 'DOATC', address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001',
      financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active',
    });
    const role = await Role.create({ key: 'doa_admin', name: 'DOA_ADMIN', permissions: ['employees.read', 'employees.create', 'employees.update', 'employees.delete'], isSystem: false, status: 'active' });
    const user = await User.create({ name: 'Emp Admin', email: 'doa-admin@fids.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [role._id], assignedCompanies: [company._id], status: 'active' });
    token = generateToken({ ...user.toObject(), roles: [role] });
    url = `/api/companies/${company._id}/employees`;
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', () => { baseUrl = `http://127.0.0.1:${server.address().port}`; resolve(); }); });
  });

  after(async () => {
    if (server) await new Promise((resolve) => { server.close(resolve); });
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  test('an employee can be saved without a Date of Appointment', async () => {
    for (const value of [undefined, '', null]) {
      const res = await create(employee({ dateOfAppointment: value }));
      assert.equal(res.status, 201, JSON.stringify(res.json));
      assert.equal((await inDb(saved(res)._id)).dateOfAppointment ?? null, null);
    }
  });

  test('a given Date of Appointment is saved, kept when not sent, and can be cleared', async () => {
    const res = await create(employee({ dateOfAppointment: '2022-02-01' }));
    assert.equal(res.status, 201, JSON.stringify(res.json));
    const id = saved(res)._id;
    assert.equal((await inDb(id)).dateOfAppointment.toISOString().slice(0, 10), '2022-02-01');
    assert.equal((await update(id, { designation: 'Senior Clerk' })).status, 200);
    assert.equal((await inDb(id)).dateOfAppointment.toISOString().slice(0, 10), '2022-02-01');
    assert.equal((await update(id, { dateOfAppointment: null })).status, 200);
    assert.equal((await inDb(id)).dateOfAppointment, null);
  });

  test('a wrong Date of Appointment is refused', async () => {
    const res = await create(employee({ dateOfAppointment: 'not-a-date' }));
    assert.equal(res.status, 400);
    assert.match(res.json.error?.message || res.json.message, /valid Date of Appointment/);
  });

  test('Date of Joining stays required', async () => {
    const res = await create(employee({ joiningDate: '' }));
    assert.equal(res.status, 400);
    assert.match(res.json.error?.message || res.json.message, /Date of Joining is required/);
  });

  test('nominee phone number is saved, read back and changed', async () => {
    const res = await create(employee({}, { mobile: '9826011111' }));
    assert.equal(res.status, 201, JSON.stringify(res.json));
    const id = saved(res)._id;
    const read = await apiCall(baseUrl, `${url}/${id}`, { token });
    assert.equal(saved(read).nomineeDetails.mobile, '9826011111');
    assert.equal((await update(id, { nomineeDetails: { mobile: '9826022222' } })).status, 200);
    const after1 = (await inDb(id)).nomineeDetails;
    assert.equal(after1.mobile, '9826022222');
    assert.equal(after1.name, 'Nominee');
    assert.equal(after1.aadhaarNumber, '345678901234');
  });

  test('nominee phone number is optional and a wrong one is refused', async () => {
    assert.equal((await create(employee())).status, 201);
    for (const mobile of ['12345', '5826011111', '98260111112', '98260abcde']) {
      const res = await create(employee({}, { mobile }));
      assert.equal(res.status, 400, mobile);
      assert.match(res.json.error?.message || res.json.message, /Nominee Phone Number/);
    }
  });

  test('an old employee without the field opens and saves, and other nominee details stay', async () => {
    const res = await create(employee());
    const id = saved(res)._id;
    await Employee.collection.updateOne({ _id: new mongoose.Types.ObjectId(String(id)) }, { $unset: { 'nomineeDetails.mobile': '', dateOfAppointment: '' } });
    const read = await apiCall(baseUrl, `${url}/${id}`, { token });
    assert.equal(read.status, 200);
    assert.equal(saved(read).nomineeDetails.mobile || '', '');
    assert.equal((await update(id, { designation: 'Manager' })).status, 200);
    const doc = await inDb(id);
    assert.equal(doc.designation, 'Manager');
    assert.equal(doc.nomineeDetails.name, 'Nominee');
    assert.equal(doc.nomineeDetails.relationship, 'Spouse');
  });
});

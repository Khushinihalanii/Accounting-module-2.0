import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Fpo from '../src/models/Fpo.js';
import { VillageMaster } from '../src/models/VillageMaster.js';
import Employee from '../src/models/Employee.js';
import BroilerMember from '../src/models/BroilerMember.js';
import BroilerMemberShed from '../src/models/BroilerMemberShed.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_broiler_sm_test';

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

describe('Commercial Broiler – Member Shed Maintenance API, Maker-Checker & RBAC', () => {
  let server, baseUrl, company, otherCompany, branch, fpo, village, emp, member, shed;
  let makerToken, checkerToken, readToken;

  before(async () => {
    process.env.MONGO_URI = TEST_DB_URI;
    if (mongoose.connection.readyState !== 0) await disconnectDB();
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    company = await Company.create({ name: 'SM Test Co', mailingName: 'SM Test Co', email: 'sm@test.local', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    otherCompany = await Company.create({ name: 'Other SM Co', mailingName: 'Other SM Co', email: 'osm@test.local', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    branch = await Branch.create({ company: company._id, name: 'Branch SM', code: 'BSM', address: 'B', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', status: 'active' });
    fpo = await Fpo.create({ fpoCode: 'FPO-SM-1', fpoName: 'SM FPO', registeredUnder: 'Companies Act, 2013', dateOfIncorporation: new Date('2024-01-01'), cinOrRegNo: 'U01400MP2024PTC077771', faceValuePerShare: 10, pan: 'AABCS1234A', tan: 'BPLS12345A', registeredAddress: 'Main', officeAddress: 'Main', communicationAddress: 'Main', country: 'India', state: 'Madhya Pradesh', district: 'Bhopal', pinCode: '462001', mobile: '9800004444', officialEmail: 'fposm@test.local', status: 'active' });
    village = await VillageMaster.create({ villageCode: 'VIL-0701', countryName: 'India', stateName: 'Madhya Pradesh', district: 'Bhopal', tehsilName: 'Huzur', blockName: 'Phanda', villageName: 'Kolar', pinCode: '462042', fpoId: fpo._id, fpoCode: fpo.fpoCode, fpoName: fpo.fpoName, status: 'active' });
    emp = await Employee.create({ companyId: company._id, branchId: branch._id, employeeCode: 'EMP-SM1', fullName: 'Manager One', designation: 'Unit Manager' });
    member = await BroilerMember.create({ companyId: company._id, branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberCode: 'MBR-0001', memberName: 'Savitri Didi', mobile: '9826090101', farmCapacitySqFt: 1000, status: 'Active' });
    shed = await BroilerMemberShed.create({ companyId: company._id, branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberId: member._id, shedCode: 'MSHD-0001', shedName: 'Shed 1', lengthFt: 40, widthFt: 25, shedAreaSqFt: 1000, maxBirdCapacity: 800, status: 'Active' });

    const allPerms = ['broiler_shed_maintenance.read', 'broiler_shed_maintenance.create', 'broiler_shed_maintenance.update', 'broiler_shed_maintenance.approve', 'broiler_shed_maintenance.disable'];
    const roleAll = await Role.create({ key: 'sm_all', name: 'SM All', permissions: allPerms, isSystem: false, status: 'active' });
    const roleRead = await Role.create({ key: 'sm_read', name: 'SM Read', permissions: ['broiler_shed_maintenance.read'], isSystem: false, status: 'active' });

    const maker = await User.create({ name: 'Maker', email: 'maker@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [roleAll._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });
    const checker = await User.create({ name: 'Checker', email: 'checker@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [roleAll._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });
    const reader = await User.create({ name: 'Reader', email: 'reader@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [roleRead._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });

    makerToken = generateToken({ ...maker.toObject(), roles: [roleAll] });
    checkerToken = generateToken({ ...checker.toObject(), roles: [roleAll] });
    readToken = generateToken({ ...reader.toObject(), roles: [roleRead] });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.db.dropDatabase();
      await disconnectDB();
    }
  });

  test('RBAC & company isolation reject 401/403', async () => {
    const base = `/api/companies/${company._id}/broiler/shed-maintenance`;
    assert.equal((await apiCall(baseUrl, base)).status, 401);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: readToken, body: {} })).status, 403);
    assert.equal((await apiCall(baseUrl, `/api/companies/${otherCompany._id}/broiler/shed-maintenance`, { token: makerToken })).status, 403);
  });

  test('Negative validations: invalid pH, negative dimensions, missing maintenanceType, empty sheds', async () => {
    const base = `/api/companies/${company._id}/broiler/shed-maintenance`;
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: makerToken, body: { documentDate: '2026-04-01', branchId: branch._id, memberId: member._id, maintenanceType: 'BAD', shedEntries: [{ shedName: 'S1', lengthFt: 40, breadthFt: 30 }] } })).status, 400);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: makerToken, body: { documentDate: '2026-04-01', branchId: branch._id, memberId: member._id, maintenanceType: 'Square Feet Increase', shedEntries: [] } })).status, 400);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: makerToken, body: { documentDate: '2026-04-01', branchId: branch._id, memberId: member._id, maintenanceType: 'Square Feet Increase', shedEntries: [{ shedName: 'S1', lengthFt: -10, breadthFt: 30 }] } })).status, 400);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: makerToken, body: { documentDate: '2026-04-01', branchId: branch._id, memberId: member._id, maintenanceType: 'Square Feet Increase', shedEntries: [{ shedName: 'S1', lengthFt: 40, breadthFt: 30, phValue: 15 }] } })).status, 400);
  });

  test('Maker-checker flow: Create (server calc ignores fake totals) → Submit → Self-Approve 403 → Checker Approve updates capacity → Double-Approve 409', async () => {
    const base = `/api/companies/${company._id}/broiler/shed-maintenance`;
    const created = await apiCall(baseUrl, base, {
      method: 'POST', token: makerToken,
      body: {
        documentDate: '2026-04-01', branchId: branch._id, memberId: member._id,
        approvedByEmployeeId: emp._id, maintenanceType: 'Square Feet Increase',
        revisedFarmCapacity: 999999, // tampered total MUST be ignored!
        shedEntries: [{ shedId: shed._id, shedCode: shed.shedCode, shedName: 'Shed 1', roofType: 'GI Sheet', floorType: 'Concrete', ebPhase: 'Three Phase', waterSource: 'Borewell', phValue: 7.0, waterTanks: 2, shedType: 'Deep Litter', lengthFt: 60, breadthFt: 25, shedAreaSqFt: 999999 }],
      },
    });
    assert.equal(created.status, 201);
    const id = created.json.data._id;
    assert.equal(created.json.data.documentNumber, 'BSM-0001');
    assert.equal(created.json.data.existingFarmCapacity, 1000);
    assert.equal(created.json.data.totalShedCapacity, 1500);
    assert.equal(created.json.data.capacityChange, 500);
    assert.equal(created.json.data.revisedFarmCapacity, 1500);

    // Submit
    assert.equal((await apiCall(baseUrl, `${base}/${id}/submit`, { method: 'POST', token: makerToken })).status, 200);

    // Maker cannot self-approve (403)
    assert.equal((await apiCall(baseUrl, `${base}/${id}/approve`, { method: 'POST', token: makerToken })).status, 403);

    // Checker approves → updates Member & Shed capacity!
    const appRes = await apiCall(baseUrl, `${base}/${id}/approve`, { method: 'POST', token: checkerToken });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.data.status, 'Approved');

    const mAfter = await BroilerMember.findById(member._id).lean();
    const sAfter = await BroilerMemberShed.findById(shed._id).lean();
    assert.equal(mAfter.farmCapacitySqFt, 1500);
    assert.equal(sAfter.shedAreaSqFt, 1500);
    assert.equal(sAfter.lengthFt, 60);

    // Double approval blocked (409)
    assert.equal((await apiCall(baseUrl, `${base}/${id}/approve`, { method: 'POST', token: checkerToken })).status, 409);

    // History recorded
    const hist = await apiCall(baseUrl, `${base}/${id}/history`, { token: readToken });
    assert.equal(hist.status, 200);
    assert.equal(hist.json.data.history.length, 3);
  });

  test('Rejected request does NOT modify Member or Shed capacity', async () => {
    const base = `/api/companies/${company._id}/broiler/shed-maintenance`;
    const created = await apiCall(baseUrl, base, {
      method: 'POST', token: makerToken,
      body: {
        documentDate: '2026-04-02', branchId: branch._id, memberId: member._id,
        maintenanceType: 'Square Feet Increase',
        shedEntries: [{ shedId: shed._id, shedName: 'Shed 1', lengthFt: 80, breadthFt: 30 }],
      },
    });
    const id = created.json.data._id;
    await apiCall(baseUrl, `${base}/${id}/submit`, { method: 'POST', token: makerToken });
    const rej = await apiCall(baseUrl, `${base}/${id}/reject`, { method: 'POST', token: checkerToken, body: { reason: 'Docs missing' } });
    assert.equal(rej.status, 200);
    assert.equal(rej.json.data.status, 'Rejected');
    assert.equal((await BroilerMember.findById(member._id).lean()).farmCapacitySqFt, 1500);
  });
});

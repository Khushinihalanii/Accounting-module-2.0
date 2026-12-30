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
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_broiler_p1_test';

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

describe('Commercial Broiler Phase 1 – Masters API & RBAC', () => {
  let server, baseUrl, company, otherCompany, branch, fpo, village, employee, adminToken, readOnlyToken;
  let shgId, memberId, shedId, agreementId;

  before(async () => {
    process.env.MONGO_URI = TEST_DB_URI;
    if (mongoose.connection.readyState !== 0) await disconnectDB();
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    company = await Company.create({ name: 'Broiler Test Co', mailingName: 'Broiler Test Co', email: 'b@test.local', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    otherCompany = await Company.create({ name: 'Other Co', mailingName: 'Other Co', email: 'o@test.local', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    branch = await Branch.create({ company: company._id, name: 'Bhopal Branch', code: 'BPL', address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', status: 'active' });
    fpo = await Fpo.create({ fpoCode: 'FPO-BR-1', fpoName: 'Broiler FPO', registeredUnder: 'Companies Act, 2013', dateOfIncorporation: new Date('2024-01-01'), cinOrRegNo: 'U01400MP2024PTC099991', faceValuePerShare: 10, pan: 'AABCB1234A', tan: 'BPLB12345A', registeredAddress: 'Main', officeAddress: 'Main', communicationAddress: 'Main', country: 'India', state: 'Madhya Pradesh', district: 'Bhopal', pinCode: '462001', mobile: '9800001111', officialEmail: 'fpobr@test.local', status: 'active' });
    village = await VillageMaster.create({ villageCode: 'VIL-0901', countryName: 'India', stateName: 'Madhya Pradesh', district: 'Bhopal', tehsilName: 'Huzur', blockName: 'Phanda', villageName: 'Kolar', pinCode: '462042', fpoId: fpo._id, fpoCode: fpo.fpoCode, fpoName: fpo.fpoName, status: 'active' });
    employee = await Employee.create({ companyId: company._id, branchId: branch._id, employeeCode: 'EMP-901', fullName: 'Ravi Supervisor', designation: 'Field Supervisor' });

    const adminRole = await Role.create({ key: 'br_admin', name: 'BR Admin', permissions: ['broiler_masters.read', 'broiler_masters.create', 'broiler_masters.update', 'broiler_masters.disable', 'broiler_masters.approve'], isSystem: false, status: 'active' });
    const readRole = await Role.create({ key: 'br_read', name: 'BR Read', permissions: ['broiler_masters.read'], isSystem: false, status: 'active' });

    const u1 = await User.create({ name: 'BR Admin', email: 'bra@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [adminRole._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });
    const u2 = await User.create({ name: 'BR Reader', email: 'brr@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [readRole._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });
    adminToken = generateToken({ ...u1.toObject(), roles: [adminRole] });
    readOnlyToken = generateToken({ ...u2.toObject(), roles: [readRole] });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.db.dropDatabase();
      await disconnectDB();
    }
  });

  test('RBAC & company isolation reject 401/403', async () => {
    const base = `/api/companies/${company._id}/broiler/members`;
    assert.equal((await apiCall(baseUrl, base)).status, 401);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: readOnlyToken, body: {} })).status, 403);
    assert.equal((await apiCall(baseUrl, `/api/companies/${otherCompany._id}/broiler/members`, { token: adminToken })).status, 403);
  });

  test('Creates SHG, Member (with bank validation & masking), Member Shed, Supervisor Mapping, and Agreement approval', async () => {
    const base = `/api/companies/${company._id}/broiler`;

    const shg = await apiCall(baseUrl, `${base}/shgs`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, shgName: 'Shakti SHG', leaderName: 'Sunita Didi' } });
    assert.equal(shg.status, 201);
    assert.equal(shg.json.data.shgCode, 'SHG-0001');
    shgId = shg.json.data._id;

    // Invalid bank account name must be rejected
    const badMem = await apiCall(baseUrl, `${base}/members`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberName: 'Sita Didi', mobile: '9826012345', bankAccountName: 'bad@mail.com' } });
    assert.equal(badMem.status, 400);

    const mem = await apiCall(baseUrl, `${base}/members`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, shgId, memberName: 'Sita Didi', mobile: '9826012345', pan: 'ABCDE1234F', aadhaarNumber: '987654321012', bankAccountName: 'Sita Devi', bankAccountNumber: '001234567890', bankIfscCode: 'SBIN0001234' } });
    assert.equal(mem.status, 201);
    assert.equal(mem.json.data.memberCode, 'MBR-0001');
    assert.equal(mem.json.data.bankAccountNumber, '001234567890');
    assert.ok(mem.json.data.maskedPan.endsWith('234F'));
    memberId = mem.json.data._id;

    const shed = await apiCall(baseUrl, `${base}/member-sheds`, { method: 'POST', token: adminToken, body: { memberId, shedName: 'Shed 1', shedType: 'Deep Litter', shedAreaSqFt: 1200, maxBirdCapacity: 1000 } });
    assert.equal(shed.status, 201);
    assert.equal(shed.json.data.shedCode, 'MSHD-0001');
    shedId = shed.json.data._id;

    const map = await apiCall(baseUrl, `${base}/supervisor-mappings`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, employeeId: employee._id, villageIds: [village._id], memberIds: [memberId], routeName: 'Route Kolar' } });
    assert.equal(map.status, 201);

    const agr = await apiCall(baseUrl, `${base}/agreements`, { method: 'POST', token: adminToken, body: { memberId, startDate: '2026-04-01', expiryDate: '2027-03-31' } });
    assert.equal(agr.status, 201);
    assert.equal(agr.json.data.agreementNumber, 'AGR-0001');
    assert.equal(agr.json.data.approvalStatus, 'Pending');
    agreementId = agr.json.data._id;

    // Read-only user cannot approve agreement
    assert.equal((await apiCall(baseUrl, `${base}/agreements/${agreementId}/decision`, { method: 'PATCH', token: readOnlyToken, body: { action: 'Approved' } })).status, 403);

    const dec = await apiCall(baseUrl, `${base}/agreements/${agreementId}/decision`, { method: 'PATCH', token: adminToken, body: { action: 'Approved' } });
    assert.equal(dec.status, 200);
    assert.equal(dec.json.data.approvalStatus, 'Approved');
  });

  test('Rejects duplicate member mobile (409) and toggles shed status', async () => {
    const base = `/api/companies/${company._id}/broiler`;
    const dup = await apiCall(baseUrl, `${base}/members`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberName: 'Dup Didi', mobile: '9826012345' } });
    assert.equal(dup.status, 409);

    const tog = await apiCall(baseUrl, `${base}/member-sheds/${shedId}/status`, { method: 'PATCH', token: adminToken });
    assert.equal(tog.status, 200);
    assert.equal(tog.json.data.status, 'Inactive');
  });

  test('Featz Soft Farm Master extensions: General Info, Supervisor, Multiple Sheds auto-calc, negative checks & derived numberOfSheds', async () => {
    const base = `/api/companies/${company._id}/broiler`;

    // Negative: invalid lat/long, negative farm capacity, ID Card type without number
    for (const bad of [
      { latitude: 95 },
      { longitude: -185 },
      { farmCapacitySqFt: -100 },
      { waterTanks: -1 },
      { idCardType: 'Driving License', idCardNumber: '' },
    ]) {
      const r = await apiCall(baseUrl, `${base}/members`, {
        method: 'POST', token: adminToken,
        body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberName: 'Bad Farm', mobile: '9826077001', ...bad },
      });
      assert.equal(r.status, 400, `Expected 400 for ${JSON.stringify(bad)}, got ${r.status}`);
    }

    // Positive: create member with full Featz Soft General & Farm Info
    const mem = await apiCall(baseUrl, `${base}/members`, {
      method: 'POST', token: adminToken,
      body: {
        branchId: branch._id, fpoId: fpo._id, villageId: village._id, supervisorId: employee._id,
        memberName: 'Geeta Farm Didi', mobile: '9826077002',
        farmType: 'Own', farmCapacitySqFt: 3000, waterTanks: 2, farmStatus: 'Active',
        idCardType: 'Driving License', idCardNumber: 'MP04-2026-0001',
        latitude: 23.2599, longitude: 77.4126, locationAddress: 'Kolar Road, Bhopal', distanceFromBranchKm: 12.5,
      },
    });
    assert.equal(mem.status, 201);
    const fmId = mem.json.data._id;

    // Negative shed checks: invalid pH, zero/negative length, exceeding farm capacity
    assert.equal((await apiCall(baseUrl, `${base}/member-sheds`, { method: 'POST', token: adminToken, body: { memberId: fmId, shedName: 'Bad pH', phValue: 15, lengthFt: 40, widthFt: 25, maxBirdCapacity: 500 } })).status, 400);
    assert.equal((await apiCall(baseUrl, `${base}/member-sheds`, { method: 'POST', token: adminToken, body: { memberId: fmId, shedName: 'Bad Dim', lengthFt: 0, widthFt: 25, maxBirdCapacity: 500 } })).status, 400);
    assert.equal((await apiCall(baseUrl, `${base}/member-sheds`, { method: 'POST', token: adminToken, body: { memberId: fmId, shedName: 'Too Big', lengthFt: 100, widthFt: 40, maxBirdCapacity: 1000 } })).status, 400);

    // Positive: create 2 sheds with auto-calculated capacity (40×25 = 1000, 50×30 = 1500 <= 3000)
    const s1 = await apiCall(baseUrl, `${base}/member-sheds`, {
      method: 'POST', token: adminToken,
      body: { memberId: fmId, shedName: 'Shed A', roofType: 'GI Sheet', floorType: 'Concrete', ebPhase: 'Three Phase', waterSource: 'Borewell', phValue: 7.1, waterTanks: 2, shedType: 'Deep Litter', lengthFt: 40, widthFt: 25, maxBirdCapacity: 800 },
    });
    assert.equal(s1.status, 201);
    assert.equal(s1.json.data.shedAreaSqFt, 1000);

    const s2 = await apiCall(baseUrl, `${base}/member-sheds`, {
      method: 'POST', token: adminToken,
      body: { memberId: fmId, shedName: 'Shed B', roofType: 'Asbestos', floorType: 'Concrete', ebPhase: 'Single Phase', waterSource: 'Open Well', phValue: 6.8, waterTanks: 1, shedType: 'Semi-Closed', lengthFt: 50, widthFt: 30, maxBirdCapacity: 1200 },
    });
    assert.equal(s2.status, 201);
    assert.equal(s2.json.data.shedAreaSqFt, 1500);

    // Update shed A dimensions → auto-recalc capacity (45×25 = 1125)
    const u1 = await apiCall(baseUrl, `${base}/member-sheds/${s1.json.data._id}`, {
      method: 'PUT', token: adminToken,
      body: { lengthFt: 45, widthFt: 25, phValue: 7.2 },
    });
    assert.equal(u1.status, 200);
    assert.equal(u1.json.data.shedAreaSqFt, 1125);

    // Derived numberOfSheds on listMembers must equal 2
    const listRes = await apiCall(baseUrl, `${base}/members?search=Geeta`, { token: adminToken });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.items[0].numberOfSheds, 2);
  });

  test('Final Member Master fields: Membership date, Director/DIN conditional, Birds Reared By, Shed & Insurance Nominees masked', async () => {
    const base = `/api/companies/${company._id}/broiler`;

    // Negative: future membership date, Director without 8-digit DIN, invalid nominee Aadhaar
    assert.equal((await apiCall(baseUrl, `${base}/members`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberName: 'Fut', mobile: '9826066001', dateOfMembership: '2099-01-01' } })).status, 400);
    assert.equal((await apiCall(baseUrl, `${base}/members`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberName: 'Dir', mobile: '9826066002', isDirector: true, dinNumber: '123' } })).status, 400);
    assert.equal((await apiCall(baseUrl, `${base}/members`, { method: 'POST', token: adminToken, body: { branchId: branch._id, fpoId: fpo._id, villageId: village._id, memberName: 'Nom', mobile: '9826066003', shedNominee: { name: 'A', aadhaarNumber: '123' } } })).status, 400);

    // Positive: valid full record with separate Shed & Insurance nominees
    const ok = await apiCall(baseUrl, `${base}/members`, {
      method: 'POST', token: adminToken,
      body: {
        branchId: branch._id, fpoId: fpo._id, villageId: village._id,
        memberName: 'Kamla Director Didi', mobile: '9826066004',
        officialEmail: 'kamla@mpwpcl.in', dateOfMembership: '2025-01-15', agreementSigned: true,
        address: 'Main Road', country: 'India', state: 'Madhya Pradesh', district: 'Bhopal', pinCode: '462001',
        isDirector: true, dinNumber: '12345678',
        birdsRearedBy: 'Caretaker', caretakerDetails: { name: 'Mohan', mobile: '9826066099', relation: 'Brother' },
        shedNominee: { name: 'Sita', relationship: 'Daughter', aadhaarNumber: '222233334444' },
        insuranceNominee: { name: 'Gita', aadhaarNumber: '555566667777' },
      },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.data.accountType, 'Member / Didi');
    assert.equal(ok.json.data.dinNumber, '12345678');
    assert.ok(ok.json.data.maskedShedNomineeAadhaar.endsWith('4444'));
    assert.ok(ok.json.data.maskedInsuranceNomineeAadhaar.endsWith('7777'));
  });
});

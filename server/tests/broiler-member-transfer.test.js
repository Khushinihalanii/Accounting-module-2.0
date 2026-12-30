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
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_broiler_mt_test';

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

describe('Commercial Broiler – Member Transfer Transaction, Workflow & RBAC', () => {
  let server, baseUrl, company, otherCompany, branchA, branchB, fpo, village, sup1, sup2, member, inactiveMember;
  let adminToken, creatorToken, readToken;
  let transferId;

  before(async () => {
    process.env.MONGO_URI = TEST_DB_URI;
    if (mongoose.connection.readyState !== 0) await disconnectDB();
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();

    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    company = await Company.create({ name: 'MT Test Co', mailingName: 'MT Test Co', email: 'mt@test.local', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    otherCompany = await Company.create({ name: 'Other MT Co', mailingName: 'Other MT Co', email: 'omt@test.local', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    branchA = await Branch.create({ company: company._id, name: 'Branch A', code: 'BRA', address: 'A', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', status: 'active' });
    branchB = await Branch.create({ company: company._id, name: 'Branch B', code: 'BRB', address: 'B', country: 'India', state: 'Madhya Pradesh', city: 'Sehore', pincode: '466001', status: 'active' });
    fpo = await Fpo.create({ fpoCode: 'FPO-MT-1', fpoName: 'MT FPO', registeredUnder: 'Companies Act, 2013', dateOfIncorporation: new Date('2024-01-01'), cinOrRegNo: 'U01400MP2024PTC088881', faceValuePerShare: 10, pan: 'AABCM1234A', tan: 'BPLM12345A', registeredAddress: 'Main', officeAddress: 'Main', communicationAddress: 'Main', country: 'India', state: 'Madhya Pradesh', district: 'Bhopal', pinCode: '462001', mobile: '9800003333', officialEmail: 'fpomt@test.local', status: 'active' });
    village = await VillageMaster.create({ villageCode: 'VIL-0801', countryName: 'India', stateName: 'Madhya Pradesh', district: 'Bhopal', tehsilName: 'Huzur', blockName: 'Phanda', villageName: 'Kolar', pinCode: '462042', fpoId: fpo._id, fpoCode: fpo.fpoCode, fpoName: fpo.fpoName, status: 'active' });
    sup1 = await Employee.create({ companyId: company._id, branchId: branchA._id, employeeCode: 'EMP-M1', fullName: 'Sup One', designation: 'Supervisor' });
    sup2 = await Employee.create({ companyId: company._id, branchId: branchB._id, employeeCode: 'EMP-M2', fullName: 'Sup Two', designation: 'Supervisor' });

    member = await BroilerMember.create({ companyId: company._id, branchId: branchA._id, fpoId: fpo._id, villageId: village._id, supervisorId: sup1._id, memberCode: 'MBR-0001', memberName: 'Rekha Didi', mobile: '9826088001', farmCapacitySqFt: 1500, status: 'Active' });
    inactiveMember = await BroilerMember.create({ companyId: company._id, branchId: branchA._id, fpoId: fpo._id, villageId: village._id, memberCode: 'MBR-0002', memberName: 'Inactive Didi', mobile: '9826088002', status: 'Inactive' });

    const adminRole = await Role.create({ key: 'mt_admin', name: 'MT Admin', permissions: ['broiler_member_transfers.read', 'broiler_member_transfers.create', 'broiler_member_transfers.update', 'broiler_member_transfers.submit', 'broiler_member_transfers.approve', 'broiler_member_transfers.reject', 'broiler_member_transfers.cancel', 'broiler_member_transfers.execute'], isSystem: false, status: 'active' });
    const creatorRole = await Role.create({ key: 'mt_creator', name: 'MT Creator', permissions: ['broiler_member_transfers.read', 'broiler_member_transfers.create', 'broiler_member_transfers.update', 'broiler_member_transfers.submit'], isSystem: false, status: 'active' });
    const readRole = await Role.create({ key: 'mt_read', name: 'MT Read', permissions: ['broiler_member_transfers.read'], isSystem: false, status: 'active' });

    const u1 = await User.create({ name: 'MT Admin', email: 'mta@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [adminRole._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });
    const u2 = await User.create({ name: 'MT Creator', email: 'mtc@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [creatorRole._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });
    const u3 = await User.create({ name: 'MT Reader', email: 'mtr@test.local', passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu', roles: [readRole._id], assignedCompanies: [company._id], allBranchesAccess: true, status: 'active' });

    adminToken = generateToken({ ...u1.toObject(), roles: [adminRole] });
    creatorToken = generateToken({ ...u2.toObject(), roles: [creatorRole] });
    readToken = generateToken({ ...u3.toObject(), roles: [readRole] });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.db.dropDatabase();
      await disconnectDB();
    }
  });

  test('RBAC & company isolation reject 401/403', async () => {
    const base = `/api/companies/${company._id}/broiler/member-transfers`;
    assert.equal((await apiCall(baseUrl, base)).status, 401);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: readToken, body: {} })).status, 403);
    assert.equal((await apiCall(baseUrl, `/api/companies/${otherCompany._id}/broiler/member-transfers`, { token: adminToken })).status, 403);
  });

  test('Negative validations: same branch, inactive member, missing reason', async () => {
    const base = `/api/companies/${company._id}/broiler/member-transfers`;
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: creatorToken, body: { memberId: member._id, fromBranchId: branchA._id, toBranchId: branchA._id, transferReason: 'Same branch' } })).status, 400);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: creatorToken, body: { memberId: inactiveMember._id, fromBranchId: branchA._id, toBranchId: branchB._id, transferReason: 'Inactive' } })).status, 400);
    assert.equal((await apiCall(baseUrl, base, { method: 'POST', token: creatorToken, body: { memberId: member._id, fromBranchId: branchA._id, toBranchId: branchB._id, transferReason: '' } })).status, 400);
  });

  test('Draft → Duplicate 409 → Submit → Lock Edit → Reject Approve by Creator → Approve & Execute atomically → Double-Execute Blocked', async () => {
    const base = `/api/companies/${company._id}/broiler/member-transfers`;

    const next = await apiCall(baseUrl, `${base}/next-code`, { token: creatorToken });
    assert.equal(next.status, 200);
    assert.equal(next.json.data.nextDocumentNumber, 'BMT-0001');

    // Create Draft (Member branch MUST NOT change yet)
    const created = await apiCall(baseUrl, base, {
      method: 'POST', token: creatorToken,
      body: { memberId: member._id, fromBranchId: branchA._id, toBranchId: branchB._id, newSupervisorId: sup2._id, fromLine: 'L1', toLine: 'L2', transferReason: 'Route realignment' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.documentNumber, 'BMT-0001');
    assert.equal(created.json.data.transferStatus, 'Draft');
    assert.equal(created.json.data.lastBatchPerformanceSnapshot.available, false);
    assert.equal(created.json.data.ledgerBalanceSnapshot.available, false);
    transferId = created.json.data._id;

    // Member still in Branch A while Draft
    const mBefore = await BroilerMember.findById(member._id).lean();
    assert.equal(String(mBefore.branchId), String(branchA._id));

    // Duplicate open transfer blocked (409)
    const dup = await apiCall(baseUrl, base, {
      method: 'POST', token: creatorToken,
      body: { memberId: member._id, fromBranchId: branchA._id, toBranchId: branchB._id, transferReason: 'Dup' },
    });
    assert.equal(dup.status, 409);

    // Submit
    const sub = await apiCall(baseUrl, `${base}/${transferId}/submit`, { method: 'PATCH', token: creatorToken });
    assert.equal(sub.status, 200);
    assert.equal(sub.json.data.transferStatus, 'Pending Approval');

    // Editing submitted transfer blocked (409)
    const badEdit = await apiCall(baseUrl, `${base}/${transferId}`, { method: 'PUT', token: creatorToken, body: { transferReason: 'Tamper' } });
    assert.equal(badEdit.status, 409);

    // Creator without approve permission gets 403
    const noApp = await apiCall(baseUrl, `${base}/${transferId}/approve`, { method: 'PATCH', token: creatorToken });
    assert.equal(noApp.status, 403);

    // Admin approves & executes atomically
    const appRes = await apiCall(baseUrl, `${base}/${transferId}/approve`, { method: 'PATCH', token: adminToken });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.data.transferStatus, 'Executed');
    assert.equal(appRes.json.data.approvalStatus, 'Approved');

    // Double-execution blocked (409)
    const dbl = await apiCall(baseUrl, `${base}/${transferId}/approve`, { method: 'PATCH', token: adminToken });
    assert.equal(dbl.status, 409);

    // Member branch & supervisor updated cleanly; cancel executed blocked (409)
    const mAfter = await BroilerMember.findById(member._id).lean();
    assert.equal(String(mAfter.branchId), String(branchB._id));
    assert.equal(String(mAfter.supervisorId), String(sup2._id));
    assert.equal((await apiCall(baseUrl, `${base}/${transferId}/cancel`, { method: 'PATCH', token: adminToken, body: { reason: 'Late' } })).status, 409);

    // History audit trail recorded
    const hist = await apiCall(baseUrl, `${base}/${transferId}/history`, { token: readToken });
    assert.equal(hist.status, 200);
    assert.equal(hist.json.data.history.length, 3); // CREATED, SUBMITTED, APPROVED_AND_EXECUTED
  });
});

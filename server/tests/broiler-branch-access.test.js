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
import BroilerShg from '../src/models/BroilerShg.js';
import BroilerMemberTransfer from '../src/models/BroilerMemberTransfer.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { disconnectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_broiler_branch_test';
const HASH = '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu';
const PERMISSIONS = [
  ...['read', 'create', 'update', 'disable', 'approve'].map((a) => `broiler_masters.${a}`),
  ...['read', 'create', 'update', 'submit', 'approve', 'reject', 'cancel'].map((a) => `broiler_member_transfers.${a}`),
  ...['read', 'create', 'update', 'approve'].map((a) => `broiler_shed_maintenance.${a}`),
];

describe('Commercial Broiler – branch access', () => {
  let server, base, company, otherCompany, north, south, closed, fpo, village, employee;
  let hq, hq2, northUser, southUser, bothUser, noBranchUser;
  const N = {};
  const S = {};

  const call = async (token, method, path, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, data: json.data, message: json.message || json.error?.message };
  };
  const must = async (token, method, path, body) => {
    const r = await call(token, method, path, body);
    assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.message}`);
    return r.data;
  };
  const refused = async (token, method, path, body) => {
    const r = await call(token, method, path, body);
    assert.equal(r.status, 403, `${method} ${path}: ${r.status} ${r.message}`);
  };
  const org = (branch) => ({ branchId: branch._id, fpoId: fpo._id, villageId: village._id });
  const names = (list, field) => list.map((x) => x[field]).sort();

  before(async () => {
    process.env.MONGO_URI = TEST_DB_URI;
    if (mongoose.connection.readyState !== 0) await disconnectDB();
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));

    const dates = { financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' };
    company = await Company.create({ name: 'Branch Co', mailingName: 'Branch Co', email: 'bc@test.local', ...dates });
    otherCompany = await Company.create({ name: 'Foreign Co', mailingName: 'Foreign Co', email: 'fc@test.local', ...dates });
    base = `http://127.0.0.1:${server.address().port}/api/companies/${company._id}/broiler`;
    const branch = (name, code, status = 'active') => Branch.create({ company: company._id, name, code, address: 'A', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal', pincode: '462001', status });
    north = await branch('North', 'NOR');
    south = await branch('South', 'SOU');
    closed = await branch('Closed', 'CLO', 'inactive');
    fpo = await Fpo.create({ fpoCode: 'FPO-BA-1', fpoName: 'BA FPO', registeredUnder: 'Companies Act, 2013', dateOfIncorporation: new Date('2024-01-01'), cinOrRegNo: 'U01400MP2024PTC066661', faceValuePerShare: 10, pan: 'AABCX1234A', tan: 'BPLX12345A', registeredAddress: 'Main', officeAddress: 'Main', communicationAddress: 'Main', country: 'India', state: 'Madhya Pradesh', district: 'Bhopal', pinCode: '462001', mobile: '9800005555', officialEmail: 'fpoba@test.local', status: 'active' });
    village = await VillageMaster.create({ villageCode: 'VIL-0601', countryName: 'India', stateName: 'Madhya Pradesh', district: 'Bhopal', tehsilName: 'Huzur', blockName: 'Phanda', villageName: 'Kolar', pinCode: '462042', fpoId: fpo._id, fpoCode: fpo.fpoCode, fpoName: fpo.fpoName, status: 'active' });
    employee = await Employee.create({ companyId: company._id, branchId: north._id, employeeCode: 'EMP-BA1', fullName: 'Ravi', designation: 'Supervisor' });

    const role = await Role.create({ key: 'ba_role', name: 'BA Role', permissions: PERMISSIONS, isSystem: false, status: 'active' });
    const user = async (key, extra) => {
      const u = await User.create({ name: key, email: `${key}@test.local`, passwordHash: HASH, roles: [role._id], assignedCompanies: [company._id], status: 'active', ...extra });
      return generateToken({ ...u.toObject(), roles: [role] });
    };
    hq = await user('hq', { allBranchesAccess: true });
    hq2 = await user('hq2', { allBranchesAccess: true });
    northUser = await user('north', { allBranchesAccess: false, assignedBranches: [north._id] });
    southUser = await user('south', { allBranchesAccess: false, assignedBranches: [south._id] });
    bothUser = await user('both', { allBranchesAccess: false, assignedBranches: [north._id, south._id] });
    noBranchUser = await user('nobranch', { allBranchesAccess: false, assignedBranches: [] });

    let mobile = 9826100000;
    for (const [side, branchDoc] of [[N, north], [S, south]]) {
      const label = branchDoc.name;
      side.shg = await must(hq, 'POST', '/shgs', { ...org(branchDoc), shgName: `${label} SHG` });
      side.member = await must(hq, 'POST', '/members', { ...org(branchDoc), memberName: `${label} Didi`, mobile: String(++mobile), farmCapacitySqFt: 5000 });
      side.shed = await must(hq, 'POST', '/member-sheds', { memberId: side.member._id, shedName: `${label} Shed`, lengthFt: 40, widthFt: 25, maxBirdCapacity: 900 });
      side.mapping = await must(hq, 'POST', '/supervisor-mappings', { branchId: branchDoc._id, fpoId: fpo._id, employeeId: employee._id, memberIds: [side.member._id], routeName: `${label} Route` });
      side.agreement = await must(hq, 'POST', '/agreements', { memberId: side.member._id, startDate: '2026-04-01', expiryDate: '2027-03-31' });
      side.maintenance = await must(hq, 'POST', '/shed-maintenance', { documentDate: '2026-04-01', branchId: branchDoc._id, memberId: side.member._id, maintenanceType: 'Square Feet Increase', shedEntries: [{ shedId: side.shed._id, shedName: `${label} Shed`, lengthFt: 50, breadthFt: 25 }] });
    }
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.db.dropDatabase();
      await disconnectDB();
    }
  });

  test('Lists and dropdowns show only the records of the user\'s own branches', async () => {
    const lists = async (token) => ({
      shgs: names((await must(token, 'GET', '/shgs')).items, 'shgName'),
      members: names((await must(token, 'GET', '/members')).items, 'memberName'),
      sheds: names((await must(token, 'GET', '/member-sheds')).items, 'shedName'),
      mappings: names((await must(token, 'GET', '/supervisor-mappings')).items, 'routeName'),
      agreements: (await must(token, 'GET', '/agreements')).items.map((a) => a.memberId.memberName).sort(),
      maintenance: names((await must(token, 'GET', '/shed-maintenance')).items, 'memberNameSnapshot'),
    });
    const only = (...labels) => ({
      shgs: labels.map((l) => `${l} SHG`), members: labels.map((l) => `${l} Didi`), sheds: labels.map((l) => `${l} Shed`),
      mappings: labels.map((l) => `${l} Route`), agreements: labels.map((l) => `${l} Didi`), maintenance: labels.map((l) => `${l} Didi`),
    });
    assert.deepEqual(await lists(northUser), only('North'));
    assert.deepEqual(await lists(southUser), only('South'));
    assert.deepEqual(await lists(bothUser), only('North', 'South'));
    assert.deepEqual(await lists(hq), only('North', 'South'));
    assert.deepEqual(await lists(noBranchUser), only());

    const lookups = await must(northUser, 'GET', '/lookups');
    assert.deepEqual([names(lookups.branches, 'name'), names(lookups.shgs, 'shgName'), names(lookups.members, 'memberName')], [['North'], ['North SHG'], ['North Didi']]);
    const options = await must(northUser, 'GET', '/shed-maintenance/options');
    assert.deepEqual([names(options.branches, 'name'), names(options.members, 'memberName')], [['North'], ['North Didi']]);
    const transfer = await must(northUser, 'GET', '/member-transfers/member-options');
    assert.deepEqual(names(transfer.fromBranches, 'name'), ['North']);
    assert.deepEqual(names(transfer.members, 'memberName'), ['North Didi']);
    assert.ok(names(transfer.branches, 'name').includes('South'), 'a Member can be sent to another branch');
  });

  test('Asking for another branch by ID is refused, and one branch can be selected', async () => {
    for (const path of ['/shgs', '/members', '/member-sheds', '/supervisor-mappings', '/agreements', '/member-transfers', '/shed-maintenance', '/shed-maintenance/options']) {
      await refused(northUser, 'GET', `${path}?branchId=${south._id}`);
    }
    await refused(northUser, 'GET', `/member-transfers/member-options?fromBranchId=${south._id}`);
    assert.equal((await must(northUser, 'GET', `/member-sheds?memberId=${S.member._id}`)).total, 0);
    assert.equal((await must(northUser, 'GET', `/member-sheds?memberId=${N.member._id}`)).total, 1);
    assert.deepEqual(names((await must(hq, 'GET', `/members?branchId=${south._id}`)).items, 'memberName'), ['South Didi']);
  });

  test('Records of another branch cannot be created, changed, disabled or approved', async () => {
    await refused(northUser, 'POST', '/shgs', { ...org(south), shgName: 'X' });
    await refused(northUser, 'PUT', `/shgs/${S.shg._id}`, { leaderName: 'X' });
    await refused(northUser, 'PATCH', `/shgs/${S.shg._id}/status`);
    await refused(northUser, 'POST', '/members', { ...org(south), memberName: 'X', mobile: '9826200001' });
    await refused(northUser, 'POST', '/members', { ...org(north), shgId: S.shg._id, memberName: 'X', mobile: '9826200002' });
    await refused(northUser, 'PUT', `/members/${S.member._id}`, { memberName: 'X' });
    await refused(northUser, 'PUT', `/members/${N.member._id}`, { branchId: south._id });
    await refused(northUser, 'PATCH', `/members/${S.member._id}/status`);
    await refused(northUser, 'POST', '/member-sheds', { memberId: S.member._id, branchId: north._id, shedName: 'X', lengthFt: 10, widthFt: 10, maxBirdCapacity: 10 });
    await refused(northUser, 'PUT', `/member-sheds/${S.shed._id}`, { shedName: 'X' });
    await refused(northUser, 'PATCH', `/member-sheds/${S.shed._id}/status`);
    const mapping = { fpoId: fpo._id, employeeId: employee._id };
    await refused(northUser, 'POST', '/supervisor-mappings', { ...mapping, branchId: south._id });
    await refused(northUser, 'POST', '/supervisor-mappings', { ...mapping, branchId: north._id, memberIds: [S.member._id] });
    await refused(northUser, 'PATCH', `/supervisor-mappings/${S.mapping._id}/status`);
    await refused(northUser, 'POST', '/agreements', { memberId: S.member._id, startDate: '2026-04-01', expiryDate: '2027-03-31' });
    await refused(northUser, 'PATCH', `/agreements/${S.agreement._id}/decision`, { action: 'Approved' });

    const maintenance = (branch, member) => ({ documentDate: '2026-04-01', branchId: branch._id, memberId: member._id, maintenanceType: 'Square Feet Increase', shedEntries: [{ shedName: 'X', lengthFt: 10, breadthFt: 10 }] });
    await refused(northUser, 'POST', '/shed-maintenance', maintenance(south, S.member));
    await refused(northUser, 'POST', '/shed-maintenance', maintenance(north, S.member));
    for (const [method, action] of [['GET', ''], ['GET', '/history'], ['PUT', ''], ['POST', '/submit'], ['POST', '/approve'], ['POST', '/reject']]) {
      await refused(northUser, method, `/shed-maintenance/${S.maintenance._id}${action}`, method === 'GET' ? undefined : { remarks: 'X', reason: 'X' });
    }
    assert.equal((await BroilerMember.findById(S.member._id).lean()).memberName, 'South Didi');
    assert.equal((await BroilerShg.findById(S.shg._id).lean()).status, 'Active');
  });

  test('Own branch work is not blocked, and an inactive branch or another company\'s Member is refused', async () => {
    assert.equal((await must(northUser, 'PUT', `/members/${N.member._id}`, { memberName: 'North Didi', fatherName: 'Ram' })).fatherName, 'Ram');
    await must(northUser, 'PUT', `/shgs/${N.shg._id}`, { leaderName: 'Radha' });
    await must(northUser, 'PUT', `/member-sheds/${N.shed._id}`, { phValue: 7 });
    assert.equal((await call(hq, 'POST', '/shgs', { ...org(closed), shgName: 'Closed SHG' })).status, 400);

    // Production has no unique index, so the service itself must refuse a repeated SHG name
    await BroilerShg.collection.dropIndexes();
    assert.equal((await call(hq, 'POST', '/shgs', { ...org(north), shgName: 'north shg' })).status, 409);
    assert.equal((await call(hq, 'PUT', `/shgs/${N.shg._id}`, { shgName: 'SOUTH SHG' })).status, 409);
    await must(hq, 'PUT', `/shgs/${N.shg._id}`, { shgName: 'North SHG' });

    const foreign = await BroilerMember.create({ companyId: otherCompany._id, branchId: north._id, fpoId: fpo._id, villageId: village._id, memberCode: 'MBR-9999', memberName: 'Foreign', mobile: '9826300001', status: 'Active' });
    assert.equal((await call(hq, 'POST', '/supervisor-mappings', { fpoId: fpo._id, employeeId: employee._id, branchId: north._id, memberIds: [foreign._id] })).status, 400);
  });

  test('Transfer: the sending branch prepares it, both branches see it, approval needs both, and the Member\'s records follow', async () => {
    const body = (from, to, member) => ({ memberId: member._id, fromBranchId: from._id, toBranchId: to._id, transferReason: 'Route change' });
    await refused(northUser, 'POST', '/member-transfers', body(south, north, S.member));
    assert.equal((await call(hq, 'POST', '/member-transfers', body(north, closed, N.member))).status, 400);

    const { _id: id } = await must(northUser, 'POST', '/member-transfers', body(north, south, N.member));
    assert.equal((await must(southUser, 'GET', '/member-transfers')).items.length, 1);
    assert.equal((await must(noBranchUser, 'GET', '/member-transfers')).items.length, 0);
    await must(southUser, 'GET', `/member-transfers/${id}`);
    await must(southUser, 'GET', `/member-transfers/${id}/history`);
    await refused(noBranchUser, 'GET', `/member-transfers/${id}`);
    await refused(southUser, 'PUT', `/member-transfers/${id}`, { transferReason: 'X' });
    await refused(southUser, 'PATCH', `/member-transfers/${id}/submit`);
    await refused(southUser, 'PATCH', `/member-transfers/${id}/cancel`);
    await must(northUser, 'PATCH', `/member-transfers/${id}/submit`);
    await refused(northUser, 'PATCH', `/member-transfers/${id}/approve`);
    await refused(southUser, 'PATCH', `/member-transfers/${id}/approve`);
    await refused(noBranchUser, 'PATCH', `/member-transfers/${id}/reject`, { reason: 'X' });
    assert.equal((await BroilerMemberTransfer.findById(id).lean()).transferStatus, 'Pending Approval');
    await must(bothUser, 'PATCH', `/member-transfers/${id}/approve`);

    assert.deepEqual(names((await must(southUser, 'GET', '/member-sheds')).items, 'shedName'), ['North Shed', 'South Shed']);
    assert.equal((await must(southUser, 'GET', '/agreements')).items.length, 2);
    assert.equal((await must(northUser, 'GET', '/member-sheds')).items.length, 0);
    await must(southUser, 'PUT', `/member-sheds/${N.shed._id}`, { phValue: 6.5 });
    await refused(northUser, 'PUT', `/member-sheds/${N.shed._id}`, { phValue: 6 });

    // The earlier branch still owns the maintenance request but may no longer change the moved Member through it
    await must(northUser, 'POST', `/shed-maintenance/${N.maintenance._id}/submit`);
    await refused(northUser, 'POST', `/shed-maintenance/${N.maintenance._id}/approve`);
    await must(hq2, 'POST', `/shed-maintenance/${N.maintenance._id}/approve`);
  });
});

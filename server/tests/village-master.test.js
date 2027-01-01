import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Fpo from '../src/models/Fpo.js';
import { VillageMaster, VillageMasterCounter } from '../src/models/VillageMaster.js';
import { disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_village_master_test';

function apiCall(baseUrl, path, { method = 'GET', token = '', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (data) headers['Content-Length'] = Buffer.byteLength(data);

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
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

describe('Village Master (under Master Record) API & RBAC Tests', () => {
  let server;
  let baseUrl;
  let adminToken;
  let limitedToken;
  let testFpo;
  let createdVillageId;

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await Promise.all([
      VillageMaster.deleteMany({}),
      VillageMasterCounter.deleteMany({}),
      Fpo.deleteMany({ fpoCode: /^FPO-VM-/ }),
      User.deleteMany({ email: /vm-test@fids\.local$/ }),
      Role.deleteMany({ name: /^VM_TEST_/ }),
    ]);

    const adminRole = await Role.create({
      key: 'vm_test_admin',
      name: 'VM_TEST_ADMIN',
      description: 'Test role with full village_master permissions',
      permissions: ['village_master.read', 'village_master.create', 'village_master.update', 'village_master.disable'],
      isSystem: false,
      status: 'active',
    });

    const limitedRole = await Role.create({
      key: 'vm_test_limited',
      name: 'VM_TEST_LIMITED',
      description: 'Test role without village_master permissions',
      permissions: ['dashboard.read'],
      isSystem: false,
      status: 'active',
    });

    const adminUser = await User.create({
      name: 'VM Test Admin',
      email: 'admin-vm-test@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [adminRole._id],
      status: 'active',
    });

    const limitedUser = await User.create({
      name: 'VM Test Limited',
      email: 'limited-vm-test@fids.local',
      passwordHash: '$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhashdu',
      roles: [limitedRole._id],
      status: 'active',
    });

    adminToken = generateToken({ ...adminUser.toObject(), roles: [adminRole] });
    limitedToken = generateToken({ ...limitedUser.toObject(), roles: [limitedRole] });

    testFpo = await Fpo.create({
      fpoCode: 'FPO-VM-001',
      fpoName: 'TEST MAHILA MURGI UTPADAK SAMITI',
      registeredUnder: 'Companies Act, 2013',
      dateOfIncorporation: new Date('2023-01-15'),
      cinOrRegNo: 'U01400MP2023PTC099991',
      faceValuePerShare: 10,
      pan: 'AABCT1234F',
      tan: 'BPLT12345A',
      registeredAddress: 'Main Road, Deori',
      officeAddress: 'Main Road, Deori',
      communicationAddress: 'Main Road, Deori',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Sagar',
      pinCode: '470226',
      mobile: '9876543210',
      officialEmail: 'vm-fpo-test@fids.local',
      status: 'active',
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await Promise.all([
      VillageMaster.deleteMany({}),
      VillageMasterCounter.deleteMany({}),
      Fpo.deleteMany({ fpoCode: /^FPO-VM-/ }),
      User.deleteMany({ email: /vm-test@fids\.local$/ }),
      Role.deleteMany({ name: /^VM_TEST_/ }),
    ]);
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  test('Rejects unauthenticated access (401) and unauthorized role (403)', async () => {
    const noAuth = await apiCall(baseUrl, '/api/village-masters');
    assert.equal(noAuth.status, 401);

    const forbidden = await apiCall(baseUrl, '/api/village-masters', { token: limitedToken });
    assert.equal(forbidden.status, 403);
  });

  test('Validates required fields and invalid Indian Pin Code', async () => {
    const missing = await apiCall(baseUrl, '/api/village-masters', {
      method: 'POST',
      token: adminToken,
      body: { countryName: 'India', stateName: 'Madhya Pradesh' },
    });
    assert.equal(missing.status, 400);
    assert.equal(missing.json.success, false);

    const badPin = await apiCall(baseUrl, '/api/village-masters', {
      method: 'POST',
      token: adminToken,
      body: {
        countryName: 'India',
        stateName: 'Madhya Pradesh',
        district: 'Sagar',
        tehsilName: 'Deori',
        blockName: 'Deori',
        villageName: 'Harrai',
        pinCode: '12AB',
        fpoId: String(testFpo._id),
      },
    });
    assert.equal(badPin.status, 400);
    assert.ok(badPin.json.error?.details?.fieldErrors?.pinCode);
  });

  test('Creates Village Master with auto-generated VIL-0001 code and auto-filled FPO Name', async () => {
    const res = await apiCall(baseUrl, '/api/village-masters', {
      method: 'POST',
      token: adminToken,
      body: {
        countryName: 'India',
        stateName: 'Madhya Pradesh',
        district: 'Sagar',
        tehsilName: 'Deori',
        blockName: 'Deori',
        villageName: 'Harrai',
        pinCode: '470226',
        fpoId: String(testFpo._id),
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.success, true);
    const v = res.json.data.village;
    assert.equal(v.villageCode, 'VIL-0001');
    assert.equal(v.fpoCode, 'FPO-VM-001');
    assert.equal(v.fpoName, 'TEST MAHILA MURGI UTPADAK SAMITI');
    assert.equal(v.noOfMember, 0);
    assert.equal(v.totalProductionSpaceSqFt, 0);
    assert.equal(v.totalPlacementCapacityBirds, 0);
    assert.equal(v.spAssigned, '');
    assert.equal(v.status, 'active');
    createdVillageId = v.id;
  });

  test('SP Assigned, members, production space and placement capacity are entered by the user', async () => {
    const base = {
      countryName: 'India', stateName: 'Madhya Pradesh', district: 'Sagar', tehsilName: 'Deori', blockName: 'Deori',
      villageName: 'Capacity Village', pinCode: '470226', fpoId: String(testFpo._id),
    };
    const call = (method, path, body) => apiCall(baseUrl, `/api/village-masters${path}`, { method, token: adminToken, body });
    for (const [field, value] of [
      ['noOfMember', -1], ['noOfMember', 2.5], ['noOfMember', 'ten'], ['totalProductionSpaceSqFt', -0.5], ['totalProductionSpaceSqFt', { $gt: 0 }],
      ['totalPlacementCapacityBirds', 10.5], ['totalPlacementCapacityBirds', 1e12], ['spAssigned', 'x'.repeat(151)],
    ]) {
      const bad = await call('POST', '', { ...base, [field]: value });
      assert.equal(bad.status, 400, `${field}=${value}`);
      assert.ok(bad.json.error.details.fieldErrors[field], field);
    }
    const pick = (v) => [v.spAssigned, v.noOfMember, v.totalProductionSpaceSqFt, v.totalPlacementCapacityBirds];
    const made = await call('POST', '', { ...base, spAssigned: '  Test   Provider ', noOfMember: '25', totalProductionSpaceSqFt: 12500.75, totalPlacementCapacityBirds: 10000 });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    const { id } = made.json.data.village;
    assert.deepEqual(pick(made.json.data.village), ['Test Provider', 25, 12500.75, 10000]);

    const other = await call('PUT', `/${id}`, { pinCode: '470227' });
    assert.deepEqual(pick(other.json.data.village), ['Test Provider', 25, 12500.75, 10000], 'values that are not sent stay');
    const cleared = await call('PUT', `/${id}`, { spAssigned: '', noOfMember: '', totalProductionSpaceSqFt: 0, totalPlacementCapacityBirds: 12000 });
    assert.deepEqual(pick(cleared.json.data.village), ['', 0, 0, 12000]);
    const read = await call('GET', `/${id}`);
    assert.deepEqual(pick(read.json.data.village), ['', 0, 0, 12000]);
    await VillageMaster.deleteOne({ _id: id });
  });

  test('Prevents duplicate village creation under same FPO and geography (409)', async () => {
    const dup = await apiCall(baseUrl, '/api/village-masters', {
      method: 'POST',
      token: adminToken,
      body: {
        countryName: 'India',
        stateName: 'madhya pradesh',
        district: 'sagar',
        tehsilName: 'deori',
        blockName: 'deori',
        villageName: '  HARRAI  ',
        pinCode: '470226',
        fpoId: String(testFpo._id),
      },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error?.code, 'DUPLICATE_VILLAGE');
  });

  test('Lists, searches, updates, and deactivates/reactivates Village Master', async () => {
    const listRes = await apiCall(baseUrl, '/api/village-masters?search=Harrai&page=1&limit=10', {
      token: adminToken,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.villages.length, 1);
    assert.equal(listRes.json.data.summary.activeCount, 1);

    const updRes = await apiCall(baseUrl, `/api/village-masters/${createdVillageId}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        villageName: 'Harrai Khurd',
        pinCode: '470227',
        villageCode: 'VIL-HACK', // Must remain immutable
      },
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.json.data.village.villageCode, 'VIL-0001');
    assert.equal(updRes.json.data.village.villageName, 'Harrai Khurd');
    assert.equal(updRes.json.data.village.pinCode, '470227');

    const deactRes = await apiCall(baseUrl, `/api/village-masters/${createdVillageId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'inactive' },
    });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.json.data.village.status, 'inactive');

    const actRes = await apiCall(baseUrl, `/api/village-masters/${createdVillageId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'active' },
    });
    assert.equal(actRes.status, 200);
    assert.equal(actRes.json.data.village.status, 'active');
  });
});

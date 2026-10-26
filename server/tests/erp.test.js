import { test, before, after } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Group from '../src/models/Group.js';
import Transaction from '../src/models/Transaction.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
let superAdminToken = '';
let regularUserToken = '';
let regularUserId = '';
let testCompanyId = '';
let isolatedCompanyId = '';

before(async () => {
  await connectDB(TEST_DB_URI);
  // Clean test database collections
  await Promise.all([
    User.deleteMany({}),
    Role.deleteMany({}),
    Company.deleteMany({}),
    Branch.deleteMany({}),
    Group.deleteMany({}),
    Transaction.deleteMany({}),
  ]);
});

after(async () => {
  await disconnectDB();
});

test('1. System bootstrap - Super Admin setup and idempotent lock', async () => {
  // First setup should succeed
  const res = await request(app)
    .post('/api/auth/setup-admin')
    .send({
      name: 'Super Administrator',
      email: 'admin@fids.local',
      password: 'AdminPassword123!',
      setupKey: env.superAdminSetupKey,
    });

  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.success, true);
  assert.ok(res.body.data.token);
  superAdminToken = res.body.data.token;

  // Second setup attempt must be locked
  const secondRes = await request(app)
    .post('/api/auth/setup-admin')
    .send({
      name: 'Hacker',
      email: 'hacker@fids.local',
      password: 'HackerPassword123!',
      setupKey: env.superAdminSetupKey,
    });

  assert.strictEqual(secondRes.status, 403);
  assert.strictEqual(secondRes.body.success, false);
});

test('2. Authentication - Login with valid credentials and invalid password', async () => {
  // Invalid password -> generic error
  const failRes = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'admin@fids.local',
      password: 'WrongPassword!',
    });

  assert.strictEqual(failRes.status, 401);
  assert.strictEqual(failRes.body.success, false);
  assert.strictEqual(failRes.body.error.code, 'INVALID_CREDENTIALS');

  // Valid login
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'admin@fids.local',
      password: 'AdminPassword123!',
    });

  assert.strictEqual(loginRes.status, 200);
  assert.strictEqual(loginRes.body.success, true);
  assert.ok(loginRes.body.data.token);
  assert.strictEqual(loginRes.body.data.user.email, 'admin@fids.local');
});

test('3. User and Role management - Super Admin creates roles and regular user', async () => {
  // Get accountant role
  const rolesRes = await request(app)
    .get('/api/roles')
    .set('Authorization', `Bearer ${superAdminToken}`);

  assert.strictEqual(rolesRes.status, 200);
  assert.ok(rolesRes.body.data.roles.length >= 4);

  const accountantRole = rolesRes.body.data.roles.find((r) => r.key === 'accountant');
  assert.ok(accountantRole);

  // Create regular user with accountant role
  const userRes = await request(app)
    .post('/api/users')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'Jane Accountant',
      email: 'jane@fids.local',
      password: 'JanePassword123!',
      roles: [accountantRole._id],
    });

  assert.strictEqual(userRes.status, 201);
  assert.strictEqual(userRes.body.success, true);
  regularUserId = userRes.body.data.user._id;

  // Login as regular user
  const regLogin = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'jane@fids.local',
      password: 'JanePassword123!',
    });

  assert.strictEqual(regLogin.status, 200);
  regularUserToken = regLogin.body.data.token;
});

test('4. Authorization - Unauthorized user cannot create new users or alter roles', async () => {
  // Jane does not have users.create permission
  const failCreate = await request(app)
    .post('/api/users')
    .set('Authorization', `Bearer ${regularUserToken}`)
    .send({
      name: 'Intruder',
      email: 'intruder@fids.local',
      password: 'IntruderPassword123!',
    });

  assert.strictEqual(failCreate.status, 403);
  assert.strictEqual(failCreate.body.success, false);
});

test('5. Company validation - Invalid dates (books beginning before FY start) rejected', async () => {
  const invalidRes = await request(app)
    .post('/api/companies')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'Invalid Date Corp',
      financialYearFrom: '2026-04-01',
      booksBeginningFrom: '2026-01-01', // Precedes FY start date
      currencyCode: 'INR',
      currencySymbol: '₹',
    });

  assert.strictEqual(invalidRes.status, 400);
  assert.strictEqual(invalidRes.body.success, false);
  assert.strictEqual(invalidRes.body.error.code, 'VALIDATION_ERROR');
});

test('6. Company creation and listing - Persists to MongoDB with INR defaults', async () => {
  const res = await request(app)
    .post('/api/companies')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'FIDS Technologies Pvt Ltd',
      mailingName: 'FIDS Technologies Private Limited',
      address: '100 Cyber City, Phase 2',
      country: 'India',
      state: 'Haryana',
      city: 'Gurugram',
      pinCode: '122002',
      phone: '+91-124-4000000',
      email: 'contact@fidstech.com',
      financialYearFrom: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
      currencyCode: 'INR',
      currencySymbol: '₹',
    });

  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.success, true);
  assert.strictEqual(res.body.data.company.name, 'FIDS Technologies Pvt Ltd');
  assert.strictEqual(res.body.data.company.currencyCode, 'INR');
  assert.strictEqual(res.body.data.company.currencySymbol, '₹');
  testCompanyId = res.body.data.company._id;

  // Also create a second isolated company for access control tests
  const res2 = await request(app)
    .post('/api/companies')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'Secret Holding Corp',
      financialYearFrom: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
    });
  isolatedCompanyId = res2.body.data.company._id;

  // List companies
  const listRes = await request(app)
    .get('/api/companies')
    .set('Authorization', `Bearer ${superAdminToken}`);

  assert.strictEqual(listRes.status, 200);
  assert.strictEqual(listRes.body.data.companies.length, 2);
});

test('7. Company Alteration - Updates persist in MongoDB', async () => {
  const updateRes = await request(app)
    .patch(`/api/companies/${testCompanyId}`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      mailingName: 'FIDS Global Technologies Pvt Ltd',
      city: 'Gurgaon',
    });

  assert.strictEqual(updateRes.status, 200);
  assert.strictEqual(updateRes.body.data.company.mailingName, 'FIDS Global Technologies Pvt Ltd');
  assert.strictEqual(updateRes.body.data.company.city, 'Gurgaon');

  // Verify directly from DB
  const doc = await Company.findById(testCompanyId);
  assert.strictEqual(doc.mailingName, 'FIDS Global Technologies Pvt Ltd');
});

test('8. Branch Management - Create branch and prevent duplicate codes within company', async () => {
  // Create first branch
  const b1 = await request(app)
    .post(`/api/companies/${testCompanyId}/branches`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'Headquarters Branch',
      code: 'HQ01',
      city: 'Gurugram',
    });

  assert.strictEqual(b1.status, 201);
  assert.strictEqual(b1.body.data.branch.code, 'HQ01');

  // Try creating duplicate branch code under the same company
  const bDuplicate = await request(app)
    .post(`/api/companies/${testCompanyId}/branches`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'Another HQ',
      code: 'HQ01', // duplicate code
      city: 'Delhi',
    });

  assert.strictEqual(bDuplicate.status, 409);
  assert.strictEqual(bDuplicate.body.success, false);
});

test('9. Group Companies - Create group and link member company', async () => {
  const gRes = await request(app)
    .post('/api/groups')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      name: 'FIDS Enterprise Group',
      description: 'Parent group company for corporate operations',
      members: [testCompanyId],
    });

  assert.strictEqual(gRes.status, 201);
  assert.strictEqual(gRes.body.data.group.members.length, 1);

  // Verify company now references group
  const compDoc = await Company.findById(testCompanyId);
  assert.strictEqual(compDoc.group.toString(), gRes.body.data.group._id.toString());
});

test('10. Data Isolation - User cannot access unassigned company', async () => {
  // Assign testCompanyId to Jane, but NOT isolatedCompanyId
  await User.findByIdAndUpdate(regularUserId, {
    $set: { assignedCompanies: [testCompanyId] },
  });

  // Re-fetch token with updated user state
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'jane@fids.local',
      password: 'JanePassword123!',
    });
  const janeToken = loginRes.body.data.token;

  // Jane should be able to view testCompanyId
  const allowedRes = await request(app)
    .get(`/api/companies/${testCompanyId}`)
    .set('Authorization', `Bearer ${janeToken}`);
  assert.strictEqual(allowedRes.status, 200);

  // Jane must NOT be able to view isolatedCompanyId
  const forbiddenRes = await request(app)
    .get(`/api/companies/${isolatedCompanyId}`)
    .set('Authorization', `Bearer ${janeToken}`);
  assert.strictEqual(forbiddenRes.status, 403);
});

test('11. Last Entry Date - Derived dynamically from actual transaction records', async () => {
  // Before any transaction is posted
  const emptyRes = await request(app)
    .get(`/api/companies/${testCompanyId}/last-entry`)
    .set('Authorization', `Bearer ${superAdminToken}`);

  assert.strictEqual(emptyRes.status, 200);
  assert.strictEqual(emptyRes.body.data.lastEntryDate, null);
  assert.strictEqual(emptyRes.body.data.displayText, 'No entries yet');

  // Post a real transaction for testCompanyId
  const txDate = '2026-05-15T10:00:00.000Z';
  await request(app)
    .post('/api/transactions')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      company: testCompanyId,
      date: txDate,
      type: 'journal',
      status: 'posted',
      referenceNumber: 'JV-2026-001',
      description: 'Opening balance journal entry',
    });

  // Verify last entry date is now updated
  const updatedRes = await request(app)
    .get(`/api/companies/${testCompanyId}/last-entry`)
    .set('Authorization', `Bearer ${superAdminToken}`);

  assert.strictEqual(updatedRes.status, 200);
  assert.ok(updatedRes.body.data.lastEntryDate);
  assert.strictEqual(new Date(updatedRes.body.data.lastEntryDate).toISOString(), txDate);
});

test('12. User Deactivation - Disabled user cannot continue authenticating', async () => {
  // Disable regular user
  const disableRes = await request(app)
    .patch(`/api/users/${regularUserId}/status`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({ status: 'disabled' });

  assert.strictEqual(disableRes.status, 200);

  // Jane attempts to call protected endpoint with prior token
  const accessRes = await request(app)
    .get(`/api/companies/${testCompanyId}`)
    .set('Authorization', `Bearer ${regularUserToken}`);

  assert.strictEqual(accessRes.status, 403);
  assert.strictEqual(accessRes.body.error.code, 'ACCOUNT_DISABLED');

  // Jane attempts to login again
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'jane@fids.local',
      password: 'JanePassword123!',
    });

  assert.strictEqual(loginRes.status, 403);
  assert.strictEqual(loginRes.body.error.code, 'ACCOUNT_DISABLED');
});

test('13. Super Admin safeguard - Cannot disable or remove last active Super Admin', async () => {
  const superAdmin = await User.findOne({ email: 'admin@fids.local' });

  const failDisable = await request(app)
    .patch(`/api/users/${superAdmin._id}/status`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({ status: 'disabled' });

  assert.strictEqual(failDisable.status, 400);
  assert.strictEqual(failDisable.body.error.code, 'LAST_SUPER_ADMIN');
});

after(async () => {
  await disconnectDB();
});


import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Phase 1: Group Master Module Tests', () => {
  let superAdminToken;
  let viewerToken;
  let companyId;
  let primaryGroupId;
  let childGroupId;
  let nestedGroupId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // Ensure super admin
    let superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdmin) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdmin);

    // Create a fresh test company
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Group Master Test Co ${Date.now()}`,
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyId = compRes.body.data.company._id;

    // Create a viewer user with read-only permission for RBAC test
    let viewerRole = await Role.findOne({ key: 'group_viewer_test' });
    if (!viewerRole) {
      viewerRole = await Role.create({
        name: 'Group Viewer Test Role',
        key: 'group_viewer_test',
        permissions: ['accounting_groups.read', 'companies.read'],
      });
    }

    let viewerUser = await User.findOne({ email: 'groupviewer@fids.local' });
    if (!viewerUser) {
      viewerUser = await User.create({
        name: 'Group Viewer',
        email: 'groupviewer@fids.local',
        passwordHash: '$2b$10$abcdefghijklmnopqrstuv',
        roles: [viewerRole._id],
        assignedCompanies: [companyId],
        isActive: true,
      });
    } else {
      viewerUser.assignedCompanies = [companyId];
      await viewerUser.save();
    }
    viewerUser = await User.findById(viewerUser._id).populate('roles');
    viewerToken = generateToken(viewerUser);
  });

  after(async () => {
    await disconnectDB();
  });

  // 1. Auto-generate group code endpoint
  test('1. Group Code Auto-Generation (GET /next-code)', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/accounting-groups/next-code`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(res.body.data?.nextCode);
    assert.match(res.body.data.nextCode, /^GRP-\d+$/i);
  });

  // 2. Create a primary group
  test('2. Create Primary Group with Section A, B & C fields', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Corporate Fixed Assets',
        code: 'GRP-CFA',
        alias: 'CFA',
        parent: null,
        nature: 'Assets',
        scheduleRequired: true,
        scheduleNumber: 'Schedule III Div I',
        isSubLedger: false,
        affectsGrossProfit: false,
        nettBalance: false,
        description: 'Primary capital assets of the corporate division',
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.group.name, 'Corporate Fixed Assets');
    assert.equal(res.body.data.group.code, 'GRP-CFA');
    assert.equal(res.body.data.group.nature, 'Assets');
    assert.equal(res.body.data.group.scheduleRequired, true);
    assert.equal(res.body.data.group.scheduleNumber, 'Schedule III Div I');
    assert.equal(res.body.data.group.status, 'active');
    assert.equal(res.body.data.group.parent, null);
    primaryGroupId = res.body.data.group._id;
  });

  // 3. Create a child group (inherits nature from parent)
  test('3. Create Child Group (inherits nature from parent)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Heavy Machinery & Equipment',
        code: 'GRP-HME',
        alias: 'HME',
        parent: primaryGroupId,
        scheduleRequired: true,
        scheduleNumber: 'Note 3(a)',
        isSubLedger: false,
        description: 'Heavy machinery sub-category',
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.group.name, 'Heavy Machinery & Equipment');
    assert.equal(res.body.data.group.nature, 'Assets'); // Inherited from parent
    childGroupId = res.body.data.group._id;
  });

  // 4. Create a nested subgroup
  test('4. Create Nested Subgroup (multi-tier hierarchy)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Excavators & Cranes',
        code: 'GRP-EXC',
        parent: childGroupId,
        description: 'Excavator machinery equipment',
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.group.nature, 'Assets');
    nestedGroupId = res.body.data.group._id;
  });

  // 5. Edit an existing group
  test('5. Edit Existing Group (alter fields and configuration)', async () => {
    const res = await request(app)
      .patch(`/api/companies/${companyId}/accounting-groups/${childGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Heavy Plant & Machinery',
        alias: 'HPM',
        scheduleNumber: 'Note 3(b) Rev',
        isSubLedger: true,
        nettBalance: true,
        description: 'Updated plant and machinery description',
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.group.name, 'Heavy Plant & Machinery');
    assert.equal(res.body.data.group.alias, 'HPM');
    assert.equal(res.body.data.group.scheduleNumber, 'Note 3(b) Rev');
    assert.equal(res.body.data.group.isSubLedger, true);
    assert.equal(res.body.data.group.nettBalance, true);
  });

  // 6. View group details
  test('6. View Group Details (GET /:id)', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/accounting-groups/${childGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.group._id, childGroupId);
    assert.equal(res.body.data.group.name, 'Heavy Plant & Machinery');
  });

  // 7. Search and filter groups
  test('7. Search and Filter Groups (search query, nature, status, parent)', async () => {
    // Search by code
    const resCode = await request(app)
      .get(`/api/companies/${companyId}/accounting-groups?search=GRP-EXC`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(resCode.status, 200);
    assert.ok(resCode.body.data.groups.some((g) => g.code === 'GRP-EXC'));

    // Filter by nature
    const resNat = await request(app)
      .get(`/api/companies/${companyId}/accounting-groups?nature=Assets`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(resNat.status, 200);
    assert.ok(resNat.body.data.groups.every((g) => g.nature === 'Assets'));

    // Filter by status
    const resStatus = await request(app)
      .get(`/api/companies/${companyId}/accounting-groups?status=active`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(resStatus.status, 200);
    assert.ok(resStatus.body.data.groups.every((g) => (g.status || 'active') === 'active'));
  });

  // 8. Duplicate group code validation
  test('8. Duplicate Group Code Validation (rejects duplicate code)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Another Asset Group',
        code: 'GRP-CFA', // Already used by primaryGroupId
        nature: 'Assets',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'DUPLICATE_GROUP_CODE');
  });

  // 9. Duplicate group name validation
  test('9. Duplicate Group Name Validation (rejects duplicate name)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Corporate Fixed Assets', // Same name as primaryGroupId
        code: 'GRP-NEW1',
        nature: 'Assets',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'DUPLICATE_GROUP_NAME');
  });

  // 10. Circular parent hierarchy validation
  test('10. Circular Parent Hierarchy Validation (prevents ancestor becoming child of descendant)', async () => {
    // Attempt to make primaryGroupId a child of nestedGroupId
    const res = await request(app)
      .patch(`/api/companies/${companyId}/accounting-groups/${primaryGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parent: nestedGroupId,
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'CIRCULAR_HIERARCHY');
  });

  // 11. Delete group with child groups (rejected)
  test('11. Delete Group with Child Groups (rejected with 400)', async () => {
    // primaryGroupId has childGroupId under it
    const res = await request(app)
      .delete(`/api/companies/${companyId}/accounting-groups/${primaryGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'CANNOT_DELETE_GROUP');
    assert.match(res.body.error.message, /child sub-group/i);
  });

  // 12. Delete group linked to a ledger (rejected)
  test('12. Delete Group Linked to a Ledger (rejected with 400)', async () => {
    // Create a ledger under nestedGroupId
    await Ledger.create({
      company: companyId,
      name: `Excavator Machine #101 ${Date.now()}`,
      group: nestedGroupId,
      openingBalance: 100000,
      openingBalanceType: 'Dr',
    });

    const res = await request(app)
      .delete(`/api/companies/${companyId}/accounting-groups/${nestedGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'CANNOT_DELETE_GROUP');
    assert.match(res.body.error.message, /linked to/i);
  });

  // 13. Inactivate a group and verify inactive group rejects new ledger creation
  test('13. Inactivate Group & Prevent Ledger Creation Under Inactive Group', async () => {
    // Inactivate childGroupId
    const inactRes = await request(app)
      .patch(`/api/companies/${companyId}/accounting-groups/${childGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        status: 'inactive',
      });

    assert.equal(inactRes.status, 200);
    assert.equal(inactRes.body.data.group.status, 'inactive');

    // Attempt to create a new ledger under this inactive group
    const ledgRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Inactive Group Test Ledger ${Date.now()}`,
        group: childGroupId,
        openingBalance: 5000,
        openingBalanceType: 'Dr',
      });

    assert.equal(ledgRes.status, 400);
    assert.equal(ledgRes.body.error.code, 'GROUP_INACTIVE');
    assert.match(ledgRes.body.error.message, /inactive/i);
  });

  // 14. RBAC Permissions verification
  test('14. RBAC Permissions Verification (viewer allowed to read, denied create/delete)', async () => {
    // Viewer can list
    const listRes = await request(app)
      .get(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(listRes.status, 200);

    // Viewer denied create (403)
    const createRes = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        name: 'Unauthorized Group',
        nature: 'Assets',
      });
    assert.equal(createRes.status, 403);

    // Viewer denied delete (403)
    const delRes = await request(app)
      .delete(`/api/companies/${companyId}/accounting-groups/${primaryGroupId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(delRes.status, 403);
  });

  // 15. Create and safely delete an unlinked custom group
  test('15. Delete Unlinked Custom Group (succeeds)', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Disposable Group ${Date.now()}`,
        code: `DISP-${Date.now()}`.slice(0, 10),
        parent: null,
        nature: 'Expenses',
      });

    assert.equal(createRes.status, 201);
    const dispId = createRes.body.data.group._id;

    const delRes = await request(app)
      .delete(`/api/companies/${companyId}/accounting-groups/${dispId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 200);
    assert.match(delRes.body.data.message, /deleted successfully/i);
  });
});

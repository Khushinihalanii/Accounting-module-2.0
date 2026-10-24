import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role, { SAFE_DEFAULT_PERMISSIONS, SYSTEM_PERMISSIONS } from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Role Permission Policy & Authorization Audit', () => {
  let superAdminToken;
  let companyAdminToken;
  let accountantToken;
  let viewerToken;
  let customRoleToken;

  let companyAId;
  let companyBId;
  let sundryDebtorsGroupId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    await ensureDefaultRoles();

    // 1. Setup Super Admin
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

    // 2. Create Two Companies (Company A & Company B)
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Enterprise Test Company Alpha',
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Enterprise Test Company Beta',
        country: 'India',
        state: 'Karnataka',
        city: 'Bengaluru',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // Get Sundry Debtors group in Company A
    const sdGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Debtors' });
    sundryDebtorsGroupId = sdGroup._id.toString();

    // Roles
    const companyAdminRole = await Role.findOne({ key: 'company_admin' });
    const accountantRole = await Role.findOne({ key: 'accountant' });
    const viewerRole = await Role.findOne({ key: 'viewer' });

    // 3. Create Company Admin assigned ONLY to Company A
    await User.deleteOne({ email: 'ca.test@fids.local' });
    const compAdminUser = new User({
      name: 'Test Company Admin',
      email: 'ca.test@fids.local',
      passwordHash: 'Password123!',
      roles: [companyAdminRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    await compAdminUser.save();
    const populatedCA = await User.findById(compAdminUser._id).populate('roles');
    companyAdminToken = generateToken(populatedCA);

    // 4. Create Accountant assigned ONLY to Company A
    await User.deleteOne({ email: 'accountant.test@fids.local' });
    const accountantUser = new User({
      name: 'Test Accountant',
      email: 'accountant.test@fids.local',
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    await accountantUser.save();
    const populatedAcc = await User.findById(accountantUser._id).populate('roles');
    accountantToken = generateToken(populatedAcc);

    // 5. Create Viewer assigned ONLY to Company A
    await User.deleteOne({ email: 'viewer.test@fids.local' });
    const viewerUser = new User({
      name: 'Test Viewer',
      email: 'viewer.test@fids.local',
      passwordHash: 'Password123!',
      roles: [viewerRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    await viewerUser.save();
    const populatedViewer = await User.findById(viewerUser._id).populate('roles');
    viewerToken = generateToken(populatedViewer);

    // 6. Create a New Custom Role via API without explicit permissions (safe defaults)
    await Role.deleteOne({ key: 'internal_auditor' });
    const customRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Internal Auditor',
        key: 'internal_auditor',
        description: 'Audit and review accounting books',
      });
    assert.equal(customRoleRes.status, 201);
    const customRole = customRoleRes.body.data.role;

    // Verify custom role automatically received safe view defaults
    for (const perm of SAFE_DEFAULT_PERMISSIONS) {
      assert.ok(
        customRole.permissions.includes(perm),
        `Custom role should inherit safe view permission: ${perm}`
      );
    }
    // Verify no mutating permissions automatically granted
    assert.ok(!customRole.permissions.includes('companies.create'));
    assert.ok(!customRole.permissions.includes('ledgers.create'));

    // Create user with this custom role assigned to Company A
    await User.deleteOne({ email: 'auditor.test@fids.local' });
    const customUser = new User({
      name: 'Test Auditor',
      email: 'auditor.test@fids.local',
      passwordHash: 'Password123!',
      roles: [customRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    await customUser.save();
    const populatedCustom = await User.findById(customUser._id).populate('roles');
    customRoleToken = generateToken(populatedCustom);
  });

  after(async () => {
    await Company.findByIdAndDelete(companyAId);
    await Company.findByIdAndDelete(companyBId);
    await User.deleteMany({
      email: { $in: ['ca.test@fids.local', 'accountant.test@fids.local', 'viewer.test@fids.local', 'auditor.test@fids.local'] },
    });
    await Role.deleteOne({ key: 'internal_auditor' });
    await disconnectDB();
  });

  test('1. All company-authorized roles can view accounting modules (groups, ledgers, stats)', async () => {
    const tokens = [
      { role: 'Super Admin', token: superAdminToken },
      { role: 'Company Admin', token: companyAdminToken },
      { role: 'Accountant', token: accountantToken },
      { role: 'Viewer', token: viewerToken },
      { role: 'Custom Role (Auditor)', token: customRoleToken },
    ];

    for (const { role, token } of tokens) {
      // View Accounting Groups
      const groupsRes = await request(app)
        .get(`/api/companies/${companyAId}/accounting-groups`)
        .set('Authorization', `Bearer ${token}`);
      assert.equal(groupsRes.status, 200, `${role} must be able to view accounting groups`);
      assert.ok(Array.isArray(groupsRes.body.data.groups));

      // View Ledgers
      const ledgersRes = await request(app)
        .get(`/api/companies/${companyAId}/ledgers`)
        .set('Authorization', `Bearer ${token}`);
      assert.equal(ledgersRes.status, 200, `${role} must be able to view ledgers`);
      assert.ok(Array.isArray(ledgersRes.body.data.ledgers));

      // View Ledger Stats
      const statsRes = await request(app)
        .get(`/api/companies/${companyAId}/ledgers/stats`)
        .set('Authorization', `Bearer ${token}`);
      assert.equal(statsRes.status, 200, `${role} must be able to view ledger stats`);
    }
  });

  test('2. Company isolation: Users cannot access unassigned Company B accounting records', async () => {
    const nonSuperAdminTokens = [
      { role: 'Company Admin', token: companyAdminToken },
      { role: 'Accountant', token: accountantToken },
      { role: 'Viewer', token: viewerToken },
      { role: 'Custom Role (Auditor)', token: customRoleToken },
    ];

    for (const { role, token } of nonSuperAdminTokens) {
      const res = await request(app)
        .get(`/api/companies/${companyBId}/accounting-groups`)
        .set('Authorization', `Bearer ${token}`);
      assert.equal(res.status, 403, `${role} must receive 403 when trying to access unassigned Company B`);
    }
  });

  test('3. Accountant can create and alter accounting groups and ledgers', async () => {
    // Create custom group
    const createGroupRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        name: 'Accountant Created Subgroup',
        parent: sundryDebtorsGroupId,
      });
    assert.equal(createGroupRes.status, 201);
    const newGroupId = createGroupRes.body.data.group._id;

    // Create ledger under subgroup
    const createLedgerRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        name: 'Accountant Client A/c',
        group: newGroupId,
        openingBalance: 15000,
        openingBalanceType: 'Dr',
      });
    assert.equal(createLedgerRes.status, 201);
    const ledgerId = createLedgerRes.body.data.ledger._id;

    // Alter ledger (opening balance & deactivation test)
    const updateLedgerRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${ledgerId}`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        openingBalance: 18500,
        isActive: false, // Deactivate
      });
    assert.equal(updateLedgerRes.status, 200);
    assert.equal(updateLedgerRes.body.data.ledger.openingBalance, 18500);
    assert.equal(updateLedgerRes.body.data.ledger.isActive, false);

    // Delete eligible custom ledger
    const deleteLedgerRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${ledgerId}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(deleteLedgerRes.status, 200);

    // Clean up subgroup
    await AccountingGroup.findByIdAndDelete(newGroupId);
  });

  test('4. Accountant CANNOT create new companies or archive/delete companies', async () => {
    // Attempt to create company
    const createCompRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        name: 'Unauthorized Accountant Company',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(createCompRes.status, 403, 'Accountant must be forbidden from creating companies');

    // Attempt to archive company
    const archiveCompRes = await request(app)
      .patch(`/api/companies/${companyAId}/status`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ status: 'archived' });
    assert.equal(archiveCompRes.status, 403, 'Accountant must be forbidden from archiving/deleting companies');
  });

  test('5. Viewer CANNOT create, update, or delete accounting records (read-only enforced)', async () => {
    // Attempt to create group
    const createGroupRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        name: 'Viewer Unauthorized Group',
        parent: sundryDebtorsGroupId,
      });
    assert.equal(createGroupRes.status, 403, 'Viewer must be forbidden from creating groups');

    // Attempt to create ledger
    const createLedgerRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        name: 'Viewer Unauthorized Ledger',
        group: sundryDebtorsGroupId,
        openingBalance: 500,
      });
    assert.equal(createLedgerRes.status, 403, 'Viewer must be forbidden from creating ledgers');

    // Get an existing ledger (Cash)
    const cashLedger = await Ledger.findOne({ company: companyAId, name: 'Cash' });
    assert.ok(cashLedger);

    // Attempt to update ledger
    const updateRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${cashLedger._id}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ openingBalance: 999999 });
    assert.equal(updateRes.status, 403, 'Viewer must be forbidden from updating ledgers');

    // Attempt to delete ledger
    const deleteRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${cashLedger._id}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(deleteRes.status, 403, 'Viewer must be forbidden from deleting ledgers');
  });

  test('6. Custom role with safe default profile cannot perform mutating actions without explicit grant', async () => {
    // Attempt to create ledger with custom role that only has safe default view profile
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${customRoleToken}`)
      .send({
        name: 'Auditor Created Ledger',
        group: sundryDebtorsGroupId,
      });
    assert.equal(createRes.status, 403, 'Custom role without explicit ledgers.create must receive 403');
  });

  test('7. Unauthorized request without token returns 401', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/accounting-groups`);
    assert.equal(res.status, 401, 'Request without token must return 401 Unauthorized');
  });
});

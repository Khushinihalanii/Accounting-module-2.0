import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Voucher from '../src/models/Voucher.js';
import VoucherType from '../src/models/VoucherType.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ROLE_TEMPLATES, getTemplatePermissions } from '../src/config/roleTemplates.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Simplified Role Management & Branch Deletion Safeguards', () => {
  let superAdminToken;
  let testCompanyId;
  let testBranchId;
  let viewerUserToken;
  let testLedgerId;
  let testVoucherTypeId;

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

    // 2. Setup Company
    let company = await Company.findOne({ name: 'Role Branch Test Co' });
    if (!company) {
      const compRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Role Branch Test Co',
          country: 'India',
          state: 'Maharashtra',
          city: 'Mumbai',
          financialYearFrom: '2026-04-01',
          booksBeginningFrom: '2026-04-01',
        });
      testCompanyId = compRes.body.data.company._id;
    } else {
      testCompanyId = company._id.toString();
    }

    // 3. Setup Head Office (Primary) and a Secondary Branch
    await Branch.deleteMany({ company: testCompanyId });

    const primaryBranch = await Branch.create({
      company: testCompanyId,
      name: 'Head Office',
      code: 'HO',
      city: 'Mumbai',
      state: 'Maharashtra',
      isPrimary: true,
      status: 'active',
    });

    const secondBranch = await Branch.create({
      company: testCompanyId,
      name: 'Pune Branch',
      code: 'PUN',
      city: 'Pune',
      state: 'Maharashtra',
      isPrimary: false,
      status: 'active',
    });
    testBranchId = secondBranch._id.toString();

    // 4. Setup an Accounting Group, Ledger and VoucherType for voucher dependency test
    let accGroup = await AccountingGroup.findOne({ company: testCompanyId, name: 'Bank Accounts' });
    if (!accGroup) {
      accGroup = await AccountingGroup.create({
        company: testCompanyId,
        name: 'Bank Accounts',
        nature: 'Assets',
        isSystem: true,
      });
    }

    let vType = await VoucherType.findOne({ company: testCompanyId });
    if (!vType) {
      vType = await VoucherType.create({
        company: testCompanyId,
        name: 'Payment Branch Test Unique',
        code: 'PBTU',
        category: 'Payment',
        isSystem: false,
      });
    }
    testVoucherTypeId = vType._id;

    let ledger = await Ledger.findOne({ company: testCompanyId, name: 'Bank Account Branch Test' });
    if (!ledger) {
      ledger = await Ledger.create({
        company: testCompanyId,
        name: 'Bank Account Branch Test',
        group: accGroup._id,
        nature: 'Assets',
      });
    }
    testLedgerId = ledger._id;
  });

  after(async () => {
    await Role.deleteMany({ key: /_test_simp_/ });
    await User.deleteMany({ email: /@test-role-branch\.local$/ });
    await disconnectDB();
  });

  // ================= PART 1: SIMPLIFIED CREATE ROLE WIZARD =================

  test('1. Role Templates API returns centralized Viewer, Accountant, Administrator archetypes', async () => {
    const res = await request(app)
      .get('/api/roles/templates')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.templates));
    const keys = res.body.data.templates.map((t) => t.key);
    assert.ok(keys.includes('viewer'));
    assert.ok(keys.includes('accountant'));
    assert.ok(keys.includes('administrator'));
  });

  test('2. Create Role automatically assigns Viewer permissions without manual matrix', async () => {
    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Custom Read Only Auditor _test_simp_1',
        description: 'Read only financial auditor',
        template: 'viewer',
        status: 'active',
        company: testCompanyId,
      });

    assert.equal(res.status, 201);
    const role = res.body.data.role;
    assert.equal(role.name, 'Custom Read Only Auditor _test_simp_1');

    // Permissions must match Viewer template exactly
    assert.ok(role.permissions.includes('vouchers.read'));
    assert.ok(role.permissions.includes('ledgers.read'));
    assert.ok(!role.permissions.includes('vouchers.create'), 'Viewer role must not have vouchers.create');
    assert.ok(!role.permissions.includes('ledgers.create'), 'Viewer role must not have ledgers.create');
    assert.ok(!role.permissions.includes('vouchers.delete'), 'Viewer role must not have vouchers.delete');
  });

  test('3. Create Role automatically assigns Accountant permissions without manual matrix', async () => {
    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Senior Billing Accountant _test_simp_2',
        description: 'General bookkeeping staff',
        template: 'accountant',
        status: 'active',
        company: testCompanyId,
      });

    assert.equal(res.status, 201);
    const role = res.body.data.role;
    assert.ok(role.permissions.includes('vouchers.create'), 'Accountant role must have vouchers.create');
    assert.ok(role.permissions.includes('ledgers.create'), 'Accountant role must have ledgers.create');
    assert.ok(!role.permissions.includes('vouchers.delete'), 'Accountant role must not have vouchers.delete');
  });

  test('4. Custom role without explicit template falls back to least-privilege (Viewer) baseline', async () => {
    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Unknown Custom Role _test_simp_3',
        description: 'Role with no template specified',
        status: 'active',
        company: testCompanyId,
      });

    assert.equal(res.status, 201);
    const role = res.body.data.role;
    assert.ok(role.permissions.includes('ledgers.read'));
    assert.ok(!role.permissions.includes('ledgers.create'), 'Fallback role must not be granted mutating access');
    assert.ok(!role.permissions.includes('vouchers.create'));
  });

  test('5. Editing a role preserves existing permissions unless template is explicitly reapplied', async () => {
    const createdRole = await Role.findOne({ name: 'Custom Read Only Auditor _test_simp_1' });
    assert.ok(createdRole);

    const originalPerms = [...createdRole.permissions];

    // Update name and description only
    const updateRes = await request(app)
      .patch(`/api/roles/${createdRole._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Auditor Renamed _test_simp_1',
        description: 'Updated description',
      });

    assert.equal(updateRes.status, 200);

    const refreshed = await Role.findById(createdRole._id);
    assert.equal(refreshed.name, 'Auditor Renamed _test_simp_1');
    assert.deepEqual(refreshed.permissions, originalPerms, 'Permissions must remain unchanged');
  });

  test('6. Viewer user can access read-only screens but is rejected on mutating operations (UI & API parity)', async () => {
    // Create viewer role user
    const viewerRole = await Role.findOne({ key: 'viewer' });
    assert.ok(viewerRole);

    const viewerUser = await User.create({
      name: 'Viewer Employee',
      email: 'viewer@test-role-branch.local',
      passwordHash: 'Password123!',
      roles: [viewerRole._id],
      assignedCompanies: [testCompanyId],
      status: 'active',
    });
    viewerUserToken = generateToken(viewerUser);

    // 1. Can view ledgers (read-only allowed)
    const viewRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${viewerUserToken}`);
    assert.equal(viewRes.status, 200, 'Viewer must have read access');

    // 2. Cannot create ledger (mutating rejected 403)
    const createRes = await request(app)
      .post(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${viewerUserToken}`)
      .send({
        name: 'Forbidden Ledger By Viewer',
        nature: 'Expenses',
      });
    assert.equal(createRes.status, 403, 'Viewer must be blocked from creating ledgers');

    // 3. Cannot post voucher (mutating rejected 403)
    const postVoucherRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${viewerUserToken}`)
      .send({
        company: testCompanyId,
        voucherType: testVoucherTypeId,
        date: '2026-05-01',
        entries: [
          { ledger: testLedgerId, type: 'Dr', amount: 100 },
          { ledger: testLedgerId, type: 'Cr', amount: 100 },
        ],
      });
    assert.equal(postVoucherRes.status, 403, 'Viewer must be blocked from posting vouchers');
  });

  // ================= PART 2: BRANCH DELETION SAFEGUARDS =================

  test('7. Primary / Default branch (HO) is protected from deletion', async () => {
    const hoBranch = await Branch.findOne({ company: testCompanyId, isPrimary: true });
    assert.ok(hoBranch);

    const res = await request(app)
      .delete(`/api/branches/${hoBranch._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'PRIMARY_BRANCH_PROTECTED');
    assert.ok(res.body.error.message.includes('primary'));
  });

  test('8. Branch with dependent vouchers/transactions is rejected with dependency explanation', async () => {
    // Create a voucher linked to testBranchId
    const voucher = await Voucher.create({
      company: testCompanyId,
      branch: testBranchId,
      voucherType: testVoucherTypeId,
      voucherNumber: 'TEST/DEP/001',
      date: new Date('2026-05-10'),
      entries: [
        { ledger: testLedgerId, type: 'Dr', amount: 500 },
        { ledger: testLedgerId, type: 'Cr', amount: 500 },
      ],
      totalDebit: 500,
      totalCredit: 500,
      status: 'posted',
      createdBy: (await User.findOne({ email: 'admin@fids.local' }))._id,
    });

    const res = await request(app)
      .delete(`/api/branches/${testBranchId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'DEPENDENCY_EXISTS');
    assert.ok(res.body.error.message.includes('voucher(s)'));
    assert.ok(res.body.error.details.canDeactivate, 'Must suggest deactivation instead');

    // Clean up voucher for subsequent tests
    await Voucher.findByIdAndDelete(voucher._id);
  });

  test('9. Independent branch with no dependencies can be deleted successfully', async () => {
    // Create a temporary independent branch
    const cleanBranch = await Branch.create({
      company: testCompanyId,
      name: 'Temporary Clean Branch',
      code: 'TEMP_DEL',
      city: 'Nashik',
      isPrimary: false,
      status: 'active',
    });

    const res = await request(app)
      .delete(`/api/branches/${cleanBranch._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(res.body.data.message.includes('successfully deleted'));

    const check = await Branch.findById(cleanBranch._id);
    assert.equal(check, null, 'Branch must be deleted from MongoDB');
  });

  test('10. Branch with dependencies can be unlinked and deleted with ?unlink=true', async () => {
    // Create an isolated company with 1 non-primary branch and a voucher
    const singleComp = await Company.create({
      name: 'Single Branch Co _test_simp_',
      country: 'India',
      state: 'Goa',
      city: 'Panaji',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    const onlyBranch = await Branch.create({
      company: singleComp._id,
      name: 'Goa Branch',
      code: 'GOA1',
      isPrimary: false,
      status: 'active',
    });

    const vDep = await Voucher.create({
      company: singleComp._id,
      branch: onlyBranch._id,
      voucherType: testVoucherTypeId,
      voucherNumber: 'TEST/UNLINK/001',
      date: new Date('2026-05-10'),
      entries: [
        { ledger: testLedgerId, type: 'Dr', amount: 300 },
        { ledger: testLedgerId, type: 'Cr', amount: 300 },
      ],
      totalDebit: 300,
      totalCredit: 300,
      status: 'posted',
      createdBy: (await User.findOne({ email: 'admin@fids.local' }))._id,
    });

    // 1. First attempt without unlink returns 400 DEPENDENCY_EXISTS
    const rejectRes = await request(app)
      .delete(`/api/branches/${onlyBranch._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(rejectRes.status, 400);
    assert.equal(rejectRes.body.error.code, 'DEPENDENCY_EXISTS');

    // 2. Second attempt with unlink=true succeeds and disassociates voucher
    const unlinkRes = await request(app)
      .delete(`/api/branches/${onlyBranch._id}?unlink=true`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(unlinkRes.status, 200);
    assert.ok(unlinkRes.body.data.message.includes('unlinked'));

    // Check branch is gone and voucher's branch field is null
    const checkBranch = await Branch.findById(onlyBranch._id);
    assert.equal(checkBranch, null);

    const refreshedVoucher = await Voucher.findById(vDep._id);
    assert.equal(refreshedVoucher.branch, null);

    // Clean up
    await Voucher.findByIdAndDelete(vDep._id);
    await Company.findByIdAndDelete(singleComp._id);
  });
});

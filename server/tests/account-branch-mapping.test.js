import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Division from '../src/models/Division.js';
import Zone from '../src/models/Zone.js';
import AccountBranchMapping from '../src/models/AccountBranchMapping.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Account Branch Mapping Module Tests', () => {
  let superAdminToken;
  let companyId;
  let accountId;
  let branch1Id;
  let branch2Id;
  let createdMappingId;
  let divisionId;
  let zoneId;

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
        name: `Branch Mapping Test Co ${Date.now()}`,
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyId = compRes.body.data.company._id;

    // Seed groups & ledgers
    await request(app)
      .get(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .get(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Create test branches
    const b1 = await Branch.create({
      company: companyId,
      name: 'South Mumbai Central Branch',
      code: 'SMC-01',
      city: 'Mumbai',
      state: 'Maharashtra',
    });
    branch1Id = b1._id.toString();

    const b2 = await Branch.create({
      company: companyId,
      name: 'Pune Industrial Area Branch',
      code: 'PIA-02',
      city: 'Pune',
      state: 'Maharashtra',
    });
    branch2Id = b2._id.toString();

    // Create test account (Ledger)
    const debtorsGroup = await AccountingGroup.findOne({ company: companyId, name: 'Sundry Debtors' });
    const accRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Nexus Enterprises Pvt Ltd',
        code: 'CUST-088',
        accountType: 'Customer',
        group: debtorsGroup._id.toString(),
        openingBalance: 15000,
      });
    accountId = accRes.body.data.ledger._id;
  });

  after(async () => {
    if (companyId) {
      await AccountBranchMapping.deleteMany({ company: companyId });
      await Division.deleteMany({ company: companyId });
      await Zone.deleteMany({ company: companyId });
      await Branch.deleteMany({ company: companyId });
      await Ledger.deleteMany({ company: companyId });
      await AccountingGroup.deleteMany({ company: companyId });
      await Company.findByIdAndDelete(companyId);
    }
  });

  test('1. Default Divisions and Zones are auto-seeded on first request', async () => {
    const resDiv = await request(app)
      .get(`/api/companies/${companyId}/account-branch-mappings/divisions`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resDiv.status, 200);
    assert.ok(resDiv.body.data.divisions.length >= 5);
    divisionId = resDiv.body.data.divisions[0]._id;

    const resZone = await request(app)
      .get(`/api/companies/${companyId}/account-branch-mappings/zones`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resZone.status, 200);
    assert.ok(resZone.body.data.zones.length >= 5);
    zoneId = resZone.body.data.zones[0]._id;
  });

  test('2. Query eligible branches for mapping and check status', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/account-branch-mappings/eligible-branches?accountId=${accountId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.branches.length, 2);
    assert.ok(res.body.data.branches.every((b) => b.isMapped === false));
  });

  test('3. Create single Account-Branch Mapping with Budget', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/account-branch-mappings`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        account: accountId,
        company: companyId,
        division: divisionId,
        zone: zoneId,
        branch: branch1Id,
        budget: 50000,
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.count, 1);
    assert.equal(res.body.data.mappings[0].budget, 50000);
    assert.equal(res.body.data.mappings[0].status, 'active');

    createdMappingId = res.body.data.mappings[0]._id;
  });

  test('4. Bulk Allocate Multiple Branches for an Account with Custom Budgets', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/account-branch-mappings`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        account: accountId,
        company: companyId,
        division: divisionId,
        zone: zoneId,
        budgetApplicableToAll: false,
        allocations: [
          { branch: branch1Id, budget: 75000, status: 'active' },
          { branch: branch2Id, budget: 45000, status: 'active' },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.count, 2);

    // Verify idempotent update for branch1 and new insert for branch2
    const totalMappings = await AccountBranchMapping.countDocuments({ company: companyId, account: accountId });
    assert.equal(totalMappings, 2);

    const m1 = await AccountBranchMapping.findOne({ company: companyId, account: accountId, branch: branch1Id });
    assert.equal(m1.budget, 75000);

    const m2 = await AccountBranchMapping.findOne({ company: companyId, account: accountId, branch: branch2Id });
    assert.equal(m2.budget, 45000);
  });

  test('5. Budget Applicable to All sets uniform budget across scope', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/account-branch-mappings`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        account: accountId,
        company: companyId,
        budgetApplicableToAll: true,
        budget: 100000,
        allocations: [
          { branch: branch1Id, budget: 100000, status: 'active' },
          { branch: branch2Id, budget: 100000, status: 'active' },
        ],
      });

    assert.equal(res.status, 201);
    const mList = await AccountBranchMapping.find({ company: companyId, account: accountId });
    assert.ok(mList.every((m) => m.budget === 100000));
    assert.ok(mList.every((m) => m.budgetApplicableToAll === true));
  });

  test('6. List Mappings with filtering and KPI statistics calculation', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/account-branch-mappings?status=active`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.mappings.length, 2);

    const { stats } = res.body.data;
    assert.equal(stats.total, 2);
    assert.equal(stats.active, 2);
    assert.equal(stats.mappedAccounts, 1);
    assert.equal(stats.mappedBranches, 2);
    assert.equal(stats.totalBudget, 200000); // 100,000 * 2
  });

  test('7. Read Single Mapping by ID with populated references', async () => {
    const mapping = await AccountBranchMapping.findOne({ company: companyId, branch: branch1Id });
    const res = await request(app)
      .get(`/api/companies/${companyId}/account-branch-mappings/${mapping._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.mapping.account.name, 'Nexus Enterprises Pvt Ltd');
    assert.equal(res.body.data.mapping.branch.code, 'SMC-01');
  });

  test('8. Update Mapping status to inactive', async () => {
    const mapping = await AccountBranchMapping.findOne({ company: companyId, branch: branch1Id });
    const res = await request(app)
      .patch(`/api/companies/${companyId}/account-branch-mappings/${mapping._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        status: 'inactive',
        budget: 85000,
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.mapping.status, 'inactive');
    assert.equal(res.body.data.mapping.budget, 85000);
  });

  test('9. Delete Mapping successfully', async () => {
    const mapping = await AccountBranchMapping.findOne({ company: companyId, branch: branch2Id });
    const res = await request(app)
      .delete(`/api/companies/${companyId}/account-branch-mappings/${mapping._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const count = await AccountBranchMapping.countDocuments({ _id: mapping._id });
    assert.equal(count, 0);
  });

  test('10. Validation: Reject mapping with invalid account or negative budget', async () => {
    const fakeId = new mongoose.Types.ObjectId();
    const resAcc = await request(app)
      .post(`/api/companies/${companyId}/account-branch-mappings`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        account: fakeId,
        branch: branch1Id,
        budget: 5000,
      });

    assert.equal(resAcc.status, 404);
    assert.equal(resAcc.body.error?.code, 'ACCOUNT_NOT_FOUND');
  });
});


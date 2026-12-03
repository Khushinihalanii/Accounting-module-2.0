import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import AccountingGroup, { PREDEFINED_ACCOUNTING_GROUPS } from '../src/models/AccountingGroup.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Accounting Groups Module (Tally.ERP 9 Phase 1)', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let customGroupId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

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

    // Create two test companies to test data isolation
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Tally Test Company Alpha',
        country: 'India',
        state: 'Karnataka',
        city: 'Bengaluru',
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
        name: 'Tally Test Company Beta',
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;
  });

  after(async () => {
    if (companyAId) {
      await AccountingGroup.deleteMany({ company: companyAId });
      await Company.findByIdAndDelete(companyAId);
    }
    if (companyBId) {
      await AccountingGroup.deleteMany({ company: companyBId });
      await Company.findByIdAndDelete(companyBId);
    }
    await disconnectDB();
  });

  test('1. Predefined groups auto-initialization: exact 28 Tally groups (15 Primary + 13 Subgroups)', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.count, 28, 'Should initialize exactly 28 groups');

    const groups = res.body.data.groups;
    const primaryGroups = groups.filter((g) => !g.parent);
    const subGroups = groups.filter((g) => !!g.parent);

    assert.equal(primaryGroups.length, 15, 'Must have 15 Primary Groups');
    assert.equal(subGroups.length, 13, 'Must have 13 Subgroups');

    // Verify all 28 have isSystem = true
    for (const g of groups) {
      assert.equal(g.isSystem, true, `Predefined group ${g.name} must be system group`);
    }

    // Verify key predefined subgroups belong to their correct primary groups
    const sundryDebtors = groups.find((g) => g.name === 'Sundry Debtors');
    assert.ok(sundryDebtors);
    assert.equal(sundryDebtors.parent.name, 'Current Assets');
    assert.equal(sundryDebtors.nature, 'Assets');
    assert.equal(sundryDebtors.isSubLedger, true);

    const sundryCreditors = groups.find((g) => g.name === 'Sundry Creditors');
    assert.ok(sundryCreditors);
    assert.equal(sundryCreditors.parent.name, 'Current Liabilities');
    assert.equal(sundryCreditors.nature, 'Liabilities');
    assert.equal(sundryCreditors.isSubLedger, true);

    const bankAccounts = groups.find((g) => g.name === 'Bank Accounts');
    assert.ok(bankAccounts);
    assert.equal(bankAccounts.parent.name, 'Current Assets');

    const reservesSurplus = groups.find((g) => g.name === 'Reserves & Surplus');
    assert.ok(reservesSurplus);
    assert.equal(reservesSurplus.parent.name, 'Capital Account');

    const salesAccounts = groups.find((g) => g.name === 'Sales Accounts');
    assert.ok(salesAccounts);
    assert.equal(salesAccounts.nature, 'Income');
    assert.equal(salesAccounts.affectsGrossProfit, true);
  });

  test('2. Group tree view (?view=tree): returns nested hierarchical tree with 15 roots', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/accounting-groups?view=tree`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.roots.length, 15, 'Root nodes must be the 15 primary groups');

    const currentAssetsNode = res.body.data.roots.find((n) => n.name === 'Current Assets');
    assert.ok(currentAssetsNode);
    assert.ok(currentAssetsNode.children.length >= 6, 'Current Assets must have multiple child subgroups');

    const childNames = currentAssetsNode.children.map((c) => c.name);
    assert.ok(childNames.includes('Bank Accounts'));
    assert.ok(childNames.includes('Cash-in-Hand'));
    assert.ok(childNames.includes('Sundry Debtors'));
  });

  test('3. Custom Group Creation: create subgroup under an existing primary group', async () => {
    const currentAssets = await AccountingGroup.findOne({ company: companyAId, name: 'Current Assets' });

    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'South Region Debtors',
        alias: 'SRD',
        parent: currentAssets._id,
        isSubLedger: true,
        description: 'Customer accounts located in Southern territory',
      });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.success, true);
    assert.equal(createRes.body.data.group.name, 'South Region Debtors');
    assert.equal(createRes.body.data.group.nature, 'Assets', 'Inherited nature from Current Assets');
    assert.equal(createRes.body.data.group.isSystem, false);
    assert.equal(createRes.body.data.group.isSubLedger, true);
    customGroupId = createRes.body.data.group._id;
  });

  test('4. Validation: reject duplicate group name in same company', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'South Region Debtors', // Duplicate of previous test
        nature: 'Assets',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'DUPLICATE_GROUP_NAME');
  });

  test('5. Hierarchy Integrity: reject circular parent-child loops', async () => {
    // Attempting to make customGroupId its own parent
    const selfParentRes = await request(app)
      .patch(`/api/companies/${companyAId}/accounting-groups/${customGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ parent: customGroupId });

    assert.equal(selfParentRes.status, 400);
    assert.equal(selfParentRes.body.error.code, 'CIRCULAR_HIERARCHY');

    // Create a child of customGroup
    const childRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Karnataka Retail Customers',
        parent: customGroupId,
      });
    const childId = childRes.body.data.group._id;

    // Now attempt to set customGroup's parent to childId -> circular loop!
    const circularRes = await request(app)
      .patch(`/api/companies/${companyAId}/accounting-groups/${customGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ parent: childId });

    assert.equal(circularRes.status, 400);
    assert.equal(circularRes.body.error.code, 'CIRCULAR_HIERARCHY');

    // Clean up child
    await AccountingGroup.findByIdAndDelete(childId);
  });

  test('6. Protection: system-defined groups cannot be deleted or renamed', async () => {
    const bankAccounts = await AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' });

    // Try deleting system group
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/accounting-groups/${bankAccounts._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 403);
    assert.equal(delRes.body.error.code, 'CANNOT_DELETE_GROUP');

    // Try renaming system group
    const renameRes = await request(app)
      .patch(`/api/companies/${companyAId}/accounting-groups/${bankAccounts._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Commercial Banking' });

    assert.equal(renameRes.status, 400);
    assert.equal(renameRes.body.error.code, 'PROTECTED_SYSTEM_GROUP');
  });

  test('7. Safe deletion: cannot delete custom group when child groups exist', async () => {
    // Create parent and child
    const parentRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Marketing Overheads', nature: 'Expenses', affectsGrossProfit: false });
    const pId = parentRes.body.data.group._id;

    const childRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Digital Ad Campaigns', parent: pId });
    const cId = childRes.body.data.group._id;

    // Attempting to delete parent must fail
    const delFail = await request(app)
      .delete(`/api/companies/${companyAId}/accounting-groups/${pId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delFail.status, 400);
    assert.ok(delFail.body.error.message.includes('child sub-group'));

    // Delete child first
    const delChild = await request(app)
      .delete(`/api/companies/${companyAId}/accounting-groups/${cId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delChild.status, 200);

    // Now parent deletion must succeed
    const delParent = await request(app)
      .delete(`/api/companies/${companyAId}/accounting-groups/${pId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delParent.status, 200);
  });

  test('8. Multi-Company isolation: Company B groups are independent of Company A', async () => {
    // List Company B
    const resB = await request(app)
      .get(`/api/companies/${companyBId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resB.status, 200);
    assert.equal(resB.body.data.count, 28, 'Company B should have its own 28 groups');

    const groupNamesB = resB.body.data.groups.map((g) => g.name);
    // Company A's custom group must NOT exist in Company B
    assert.ok(!groupNamesB.includes('South Region Debtors'));

    // Creating group in Company B with same name 'South Region Debtors' must succeed
    const currentAssetsB = await AccountingGroup.findOne({ company: companyBId, name: 'Current Assets' });
    const createB = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'South Region Debtors',
        parent: currentAssetsB._id,
      });

    assert.equal(createB.status, 201);
  });

  test('9. View (GET by id), Edit (PATCH), and Subgroup Creation preserve ID and auto-generated code', async () => {
    // 1. View custom group by ID
    const viewRes = await request(app)
      .get(`/api/companies/${companyAId}/accounting-groups/${customGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.body.data.group._id, customGroupId);
    assert.equal(viewRes.body.data.group.name, 'South Region Debtors');
    assert.equal(viewRes.body.data.group.parent.name, 'Current Assets');
    assert.ok(viewRes.body.data.group.code, 'Auto-generated group code must be present');

    const originalCode = viewRes.body.data.group.code;

    // 2. Alter custom group details via PATCH and verify code remains immutable
    const editRes = await request(app)
      .patch(`/api/companies/${companyAId}/accounting-groups/${customGroupId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'South Territory Debtors',
        alias: 'STD',
        scheduleRequired: true,
        scheduleNumber: 'Sch-12',
        isSubLedger: true,
        nettBalance: false,
        description: 'Updated description',
        status: 'active',
      });

    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.group._id, customGroupId);
    assert.equal(editRes.body.data.group.name, 'South Territory Debtors');
    assert.equal(editRes.body.data.group.alias, 'STD');
    assert.equal(editRes.body.data.group.scheduleNumber, 'Sch-12');
    assert.equal(editRes.body.data.group.nettBalance, false);
    assert.equal(editRes.body.data.group.code, originalCode, 'Group code must not regenerate on edit');

    // 3. Create subgroup under the edited group
    const subRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Chennai Wholesale Debtors',
        parent: customGroupId,
        isSubLedger: true,
      });

    assert.equal(subRes.status, 201);
    assert.equal(subRes.body.data.group.parent._id, customGroupId);
    assert.equal(subRes.body.data.group.nature, 'Assets');
    assert.ok(subRes.body.data.group.code && subRes.body.data.group.code !== originalCode);
  });

  after(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        if (companyAId) await Company.findByIdAndDelete(companyAId);
        if (companyBId) await Company.findByIdAndDelete(companyBId);
      }
    } catch (_) {}
    await disconnectDB();
  });
});


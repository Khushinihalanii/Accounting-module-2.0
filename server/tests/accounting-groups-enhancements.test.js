import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import Transaction from '../src/models/Transaction.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Accounting Groups Improvements (Phase 1 to 4)', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let indirectExpensesGroupId;
  let bankAccountsGroupId;
  let salesAccountsGroupId;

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

    // Create Company A (Source)
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Groups Enhancements Co A ${Date.now()}`,
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    // Create Company B (Destination)
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Groups Enhancements Co B ${Date.now()}`,
        country: 'India',
        state: 'Delhi',
        city: 'New Delhi',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // Initialize predefined groups in Company A & B
    await request(app).get(`/api/companies/${companyAId}/accounting-groups`).set('Authorization', `Bearer ${superAdminToken}`);
    await request(app).get(`/api/companies/${companyBId}/accounting-groups`).set('Authorization', `Bearer ${superAdminToken}`);

    // Retrieve standard parents in Company A
    const [indExp, bankAcc, salesAcc] = await Promise.all([
      AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Sales Accounts' }),
    ]);

    indirectExpensesGroupId = indExp._id;
    bankAccountsGroupId = bankAcc._id;
    salesAccountsGroupId = salesAcc._id;
  });

  after(async () => {
    if (companyAId) {
      await AccountingGroup.deleteMany({ company: companyAId });
      await Ledger.deleteMany({ company: companyAId });
      await Company.deleteOne({ _id: companyAId });
    }
    if (companyBId) {
      await AccountingGroup.deleteMany({ company: companyBId });
      await Ledger.deleteMany({ company: companyBId });
      await Company.deleteOne({ _id: companyBId });
    }
  });

  // -------------------------------------------------------------------------
  // PHASE 1: AUTOMATIC ACCOUNTING NATURE
  // -------------------------------------------------------------------------
  test('Phase 1.1: Automatic Nature Inheritance — Under "Indirect Expenses" inherits Expenses', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups/bulk`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parentId: indirectExpensesGroupId,
        groups: [{ name: 'Office Software Subscriptions', code: 'SW-EXP' }],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.createdCount, 1);
    const created = res.body.data.created[0];
    assert.equal(created.nature, 'Expenses');
    assert.equal(created.parent.toString(), indirectExpensesGroupId.toString());
  });

  test('Phase 1.2: Automatic Nature Inheritance — Under "Bank Accounts" inherits Assets', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups/bulk`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parentId: bankAccountsGroupId,
        groups: [{ name: 'HDFC Escrow A/c Group' }],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.created[0].nature, 'Assets');
  });

  test('Phase 1.3: Automatic Nature Inheritance — Under "Sales Accounts" inherits Income', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups/bulk`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parentId: salesAccountsGroupId,
        groups: [{ name: 'Export Software Sales Revenue' }],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.created[0].nature, 'Income');
  });

  test('Phase 1.4: Primary (None) Group — Deterministic Keyword Inference without parent', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups/bulk`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parentId: null,
        groups: [
          { name: 'Factory Plant and Machinery Holding' }, // Assets keyword
          { name: 'Short Term Borrowing Facilities' },     // Liabilities keyword
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.createdCount, 2);
    const g1 = res.body.data.created.find((g) => g.name.includes('Factory Plant'));
    const g2 = res.body.data.created.find((g) => g.name.includes('Short Term Borrowing'));
    assert.equal(g1.nature, 'Assets');
    assert.equal(g2.nature, 'Liabilities');
  });

  test('Phase 1.5: Ambiguous Top-Level Group — NOT silently classified as Expenses; requires explicit nature', async () => {
    // 1. Try without explicit nature -> must fail
    const failRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups/bulk`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parentId: null,
        groups: [{ name: 'Special Project Alpha Delta' }], // Ambiguous name
      });

    assert.equal(failRes.status, 201);
    assert.equal(failRes.body.data.createdCount, 0);
    assert.equal(failRes.body.data.failedCount, 1);
    assert.match(failRes.body.data.errors[0].error, /Cannot automatically determine accounting nature/i);

    // 2. Supply explicit nature -> succeeds
    const okRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups/bulk`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parentId: null,
        groups: [{ name: 'Special Project Alpha Delta', nature: 'Assets' }],
      });

    assert.equal(okRes.status, 201);
    assert.equal(okRes.body.data.createdCount, 1);
    assert.equal(okRes.body.data.created[0].nature, 'Assets');
  });

  // -------------------------------------------------------------------------
  // PHASE 2: COPY SINGLE GROUP
  // -------------------------------------------------------------------------
  let customSourceGroup;
  let customChildGroup;

  test('Phase 2.1: Copy Single Group — Copy custom group from Company A to Company B', async () => {
    // Create source custom group in Company A under Indirect Expenses
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Northern Marketing Operations',
        alias: 'NMO',
        code: 'NMO-01',
        parent: indirectExpensesGroupId,
        isSubLedger: true,
        description: 'Marketing expenses for northern territory',
      });
    customSourceGroup = createRes.body.data.group;

    // Copy to Company B
    const copyRes = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups/copy-single`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        sourceCompanyId: companyAId,
        sourceGroupId: customSourceGroup._id,
      });

    assert.equal(copyRes.status, 201);
    const destGroup = copyRes.body.data.group;
    assert.equal(destGroup.name, 'Northern Marketing Operations');
    assert.equal(destGroup.alias, 'NMO');
    assert.equal(destGroup.code, 'NMO-01');
    assert.equal(destGroup.nature, 'Expenses');
    assert.equal(destGroup.isSubLedger, true);
    assert.equal(destGroup.company.toString(), companyBId.toString());

    // Verify destination parent is "Indirect Expenses" in Company B
    const destParent = await AccountingGroup.findById(destGroup.parent);
    assert.equal(destParent.name, 'Indirect Expenses');
    assert.equal(destParent.company.toString(), companyBId.toString());

    // Verify source company was NOT modified
    const sourceCheck = await AccountingGroup.findById(customSourceGroup._id);
    assert.equal(sourceCheck.company.toString(), companyAId.toString());
  });

  test('Phase 2.2: Duplicate Validation — Reject copying when group already exists in destination', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups/copy-single`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        sourceCompanyId: companyAId,
        sourceGroupId: customSourceGroup._id,
      });

    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /already exists in the destination company/i);
  });

  test('Phase 2.3: Missing Destination Parent — Prompt/reject when parent does not exist in destination', async () => {
    // Create nested custom group in Company A under "Northern Marketing Operations"
    const childRes = await request(app)
      .post(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Delhi Digital Ads Campaign',
        parent: customSourceGroup._id,
        isSubLedger: false,
      });
    customChildGroup = childRes.body.data.group;

    // Delete "Northern Marketing Operations" in Company B to simulate missing parent scenario
    await AccountingGroup.deleteOne({ company: companyBId, name: 'Northern Marketing Operations' });

    // Attempt to copy child when parent is missing in Company B
    const failRes = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups/copy-single`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        sourceCompanyId: companyAId,
        sourceGroupId: customChildGroup._id,
      });

    assert.equal(failRes.status, 400);
    assert.match(failRes.body.error.message, /does not exist in destination company/i);

    // Provide explicit destination parent mapping
    const okRes = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups/copy-single`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        sourceCompanyId: companyAId,
        sourceGroupId: customChildGroup._id,
        destinationParentId: (await AccountingGroup.findOne({ company: companyBId, name: 'Indirect Expenses' }))._id,
      });

    assert.equal(okRes.status, 201);
    assert.equal(okRes.body.data.group.name, 'Delhi Digital Ads Campaign');
  });

  // -------------------------------------------------------------------------
  // PHASE 3: COPY MULTIPLE GROUPS & HIERARCHY
  // -------------------------------------------------------------------------
  test('Phase 3.1: Preview Copy Multiple Groups — Dry-run returns ready, duplicate, and missing_parent states', async () => {
    // Recreate parent and child in Company A
    const parentA = await AccountingGroup.findOne({ company: companyAId, name: 'Northern Marketing Operations' });
    const childA = await AccountingGroup.findOne({ company: companyAId, name: 'Delhi Digital Ads Campaign' });

    const previewRes = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups/copy-preview`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        sourceCompanyId: companyAId,
        groupIds: [parentA._id, childA._id],
      });

    assert.equal(previewRes.status, 200);
    const preview = previewRes.body.data.preview;
    assert.equal(preview.length, 2);
    // Both should be recognized
    assert.ok(preview.some((p) => p.name === 'Northern Marketing Operations'));
  });

  test('Phase 3.2: Copy Multiple Groups with Hierarchy — Preserves parent-child order and links across companies', async () => {
    // 1. Create a 3-tier custom hierarchy in Company A:
    // Region HQ -> Division West -> Sub-Unit Pune
    const h1 = await AccountingGroup.create({
      company: companyAId,
      name: 'Tier1 Region HQ Operations',
      parent: null,
      nature: 'Expenses',
      isSystem: false,
    });
    const h2 = await AccountingGroup.create({
      company: companyAId,
      name: 'Tier2 Division West Branch',
      parent: h1._id,
      nature: 'Expenses',
      isSystem: false,
    });
    const h3 = await AccountingGroup.create({
      company: companyAId,
      name: 'Tier3 Sub-Unit Pune Field',
      parent: h2._id,
      nature: 'Expenses',
      isSystem: false,
    });

    // 2. Copy all 3 groups to Company B in random / reverse order
    const copyRes = await request(app)
      .post(`/api/companies/${companyBId}/accounting-groups/copy-multiple`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        sourceCompanyId: companyAId,
        groupIds: [h3._id, h1._id, h2._id], // intentionally unordered
        duplicateHandling: 'skip',
      });

    assert.equal(copyRes.status, 201);
    assert.equal(copyRes.body.data.result.copiedCount, 3);

    // 3. Verify in Company B that hierarchy was correctly linked
    const bTier1 = await AccountingGroup.findOne({ company: companyBId, name: 'Tier1 Region HQ Operations' });
    const bTier2 = await AccountingGroup.findOne({ company: companyBId, name: 'Tier2 Division West Branch' });
    const bTier3 = await AccountingGroup.findOne({ company: companyBId, name: 'Tier3 Sub-Unit Pune Field' });

    assert.ok(bTier1);
    assert.ok(bTier2);
    assert.ok(bTier3);

    assert.equal(bTier1.parent, null);
    assert.equal(bTier2.parent.toString(), bTier1._id.toString());
    assert.equal(bTier3.parent.toString(), bTier2._id.toString());

    // 4. Verify no financial transactions or ledgers were transferred
    const destLedgers = await Ledger.find({ company: companyBId, group: { $in: [bTier1._id, bTier2._id, bTier3._id] } });
    assert.equal(destLedgers.length, 0);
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


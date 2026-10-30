import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import CostCategory from '../src/models/CostCategory.js';
import CostCentre from '../src/models/CostCentre.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Cost Category and Cost Centre Masters with Ledger Integration', () => {
  let superAdminToken;
  let testCompanyA;
  let testCompanyB;
  let indirectExpensesGroup;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    let superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdminUser);

    // Create Test Company A
    testCompanyA = await Company.create({
      name: 'Cost Masters Test Corp A ' + Date.now(),
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      baseCurrencySymbol: '₹',
      formalName: 'INR',
      status: 'active',
    });

    // Create Test Company B (for multi-company isolation)
    testCompanyB = await Company.create({
      name: 'Cost Masters Test Corp B ' + Date.now(),
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      baseCurrencySymbol: '₹',
      formalName: 'INR',
      status: 'active',
    });

    // Create an accounting group for ledger tests
    indirectExpensesGroup = await AccountingGroup.create({
      company: testCompanyA._id,
      name: 'Indirect Expenses Test CC ' + Date.now(),
      nature: 'Expenses',
      isSystem: false,
    });
  });

  after(async () => {
    if (testCompanyA) {
      await CostCentre.deleteMany({ company: testCompanyA._id });
      await CostCategory.deleteMany({ company: testCompanyA._id });
      await Ledger.deleteMany({ company: testCompanyA._id });
      await AccountingGroup.deleteMany({ company: testCompanyA._id });
      await Company.findByIdAndDelete(testCompanyA._id);
    }
    if (testCompanyB) {
      await CostCentre.deleteMany({ company: testCompanyB._id });
      await CostCategory.deleteMany({ company: testCompanyB._id });
      await Company.findByIdAndDelete(testCompanyB._id);
    }
    await disconnectDB();
  });

  let createdCategory1;
  let createdCategory2;

  test('1. Create Cost Category: creates successfully with unique code and status', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-categories`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Primary Cost Category',
        code: 'CAT-PRI',
        description: 'Default primary revenue/expense cost category',
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.category.name, 'Primary Cost Category');
    assert.equal(res.body.data.category.code, 'CAT-PRI');
    createdCategory1 = res.body.data.category;
  });

  test('2. Create Cost Category Validation: rejects empty name and duplicate code', async () => {
    // Empty name
    const emptyNameRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-categories`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: '   ',
        code: 'CAT-ERR',
      });
    assert.equal(emptyNameRes.status, 400);

    // Duplicate code in same company
    const dupCodeRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-categories`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Another Category',
        code: 'CAT-PRI',
      });
    assert.equal(dupCodeRes.status, 409);
    assert.equal(dupCodeRes.body.error.code, 'DUPLICATE_CODE');
  });

  test('3. Multi-Company Isolation: Company B can use the same category code', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyB._id}/cost-categories`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Primary Cost Category Company B',
        code: 'CAT-PRI', // Same code as in Company A
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.category.code, 'CAT-PRI');
  });

  test('4. Edit Cost Category: updates name, description, and status', async () => {
    // Create second category
    const cat2Res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-categories`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Projects & Contracts',
        code: 'CAT-PRJ',
        description: 'Tracking client projects',
        status: 'active',
      });
    assert.equal(cat2Res.status, 201);
    createdCategory2 = cat2Res.body.data.category;

    // Update category 2
    const updateRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/cost-categories/${createdCategory2._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Client Projects & Contracts',
        description: 'Updated client project tracking description',
        status: 'active',
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.category.name, 'Client Projects & Contracts');
    assert.equal(updateRes.body.data.category.description, 'Updated client project tracking description');
  });

  test('5. List Cost Categories: supports search and returns statistics', async () => {
    const listRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/cost-categories?search=Projects`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.categories.length >= 1);
    assert.ok(listRes.body.data.stats.total >= 2);
    assert.ok(listRes.body.data.stats.active >= 2);
  });

  let topCentre1;
  let childCentre1;

  test('6. Create Cost Centre: creates top-level centre under category successfully', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-centres`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Mumbai Regional Operations',
        code: 'CC-MUM',
        category: createdCategory1._id,
        description: 'Western regional division',
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.centre.name, 'Mumbai Regional Operations');
    assert.equal(res.body.data.centre.code, 'CC-MUM');
    assert.equal(res.body.data.centre.parent, null);
    topCentre1 = res.body.data.centre;
  });

  test('7. Create Hierarchical Child Cost Centre: links parent centre under same category', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-centres`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Andheri Branch Unit',
        code: 'CC-MUM-AND',
        category: createdCategory1._id,
        parent: topCentre1._id,
        description: 'Sub-centre under Mumbai Operations',
        status: 'active',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.centre.name, 'Andheri Branch Unit');
    assert.equal(res.body.data.centre.parent._id.toString(), topCentre1._id.toString());
    childCentre1 = res.body.data.centre;
  });

  test('8. Cost Centre Validation: rejects duplicate code and invalid category', async () => {
    // Duplicate code
    const dupRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-centres`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Another Centre',
        code: 'CC-MUM',
        category: createdCategory1._id,
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_CODE');

    // Invalid category ID
    const badCatRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/cost-centres`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bad Cat Centre',
        code: 'CC-BAD',
        category: new mongoose.Types.ObjectId(),
      });
    assert.equal(badCatRes.status, 400);
    assert.equal(badCatRes.body.error.code, 'INVALID_CATEGORY');
  });

  test('9. Circular Hierarchy Protection: prevents centre from selecting itself or child as parent', async () => {
    // Selecting itself as parent
    const selfParentRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/cost-centres/${topCentre1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parent: topCentre1._id,
      });
    assert.equal(selfParentRes.status, 400);
    assert.equal(selfParentRes.body.error.code, 'INVALID_PARENT');

    // Selecting childCentre1 as parent of topCentre1 (circular cycle A -> B -> A)
    const circularRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/cost-centres/${topCentre1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        parent: childCentre1._id,
      });
    assert.equal(circularRes.status, 400);
    assert.equal(circularRes.body.error.code, 'CIRCULAR_HIERARCHY');
  });

  test('10. Deletion Safeguards: cannot delete Cost Category while cost centres exist', async () => {
    const delRes = await request(app)
      .delete(`/api/companies/${testCompanyA._id}/cost-categories/${createdCategory1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 400);
    assert.equal(delRes.body.error.code, 'DEPENDENCY_EXISTS');
    assert.ok(delRes.body.error.message.includes('associated cost centre(s)'));
  });

  test('11. Deletion Safeguards: cannot delete Cost Centre while child cost centres exist', async () => {
    const delRes = await request(app)
      .delete(`/api/companies/${testCompanyA._id}/cost-centres/${topCentre1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 400);
    assert.equal(delRes.body.error.code, 'DEPENDENCY_EXISTS');
    assert.ok(delRes.body.error.message.includes('sub-centre(s)'));
  });

  test('12. Safe Deletion: child centre and then empty category can be deleted', async () => {
    // 1. Delete child centre
    const delChildRes = await request(app)
      .delete(`/api/companies/${testCompanyA._id}/cost-centres/${childCentre1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delChildRes.status, 200);

    // 2. Now topCentre1 can be deleted
    const delTopRes = await request(app)
      .delete(`/api/companies/${testCompanyA._id}/cost-centres/${topCentre1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delTopRes.status, 200);

    // 3. Category2 has no cost centres, can be deleted
    const delCat2Res = await request(app)
      .delete(`/api/companies/${testCompanyA._id}/cost-categories/${createdCategory2._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delCat2Res.status, 200);
  });

  test('13. Ledger Master Integration: saves and retrieves costCentresApplicable: true', async () => {
    // Create new Ledger with Cost Centres enabled
    const createLedgerRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Staff Travel & Conveyance ' + Date.now(),
        group: indirectExpensesGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
        costCentresApplicable: true,
      });

    assert.equal(createLedgerRes.status, 201);
    const createdLedger = createLedgerRes.body.data.ledger;
    assert.equal(createdLedger.costCentresApplicable, true);

    // Verify in database
    const dbLedger = await Ledger.findById(createdLedger._id);
    assert.equal(dbLedger.costCentresApplicable, true);

    // Alter Ledger: disable costCentresApplicable
    const alterRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/ledgers/${createdLedger._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        costCentresApplicable: false,
      });

    assert.equal(alterRes.status, 200);
    const updatedLedger = alterRes.body.data.ledger;
    assert.equal(updatedLedger.costCentresApplicable, false);

    const dbUpdated = await Ledger.findById(createdLedger._id);
    assert.equal(dbUpdated.costCentresApplicable, false);
  });
});

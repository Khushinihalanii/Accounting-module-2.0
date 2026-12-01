import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import request from 'supertest';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { runCodeBackfillAndVerify } from '../src/services/codeBackfillService.js';

import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import MasterSequence from '../src/models/MasterSequence.js';
import Employee from '../src/models/Employee.js';
import Vendor from '../src/models/Vendor.js';
import Warehouse from '../src/models/Warehouse.js';
import StockItem from '../src/models/StockItem.js';
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import ItemCategory from '../src/models/ItemCategory.js';
import CostCategory from '../src/models/CostCategory.js';
import CostCentre from '../src/models/CostCentre.js';
import OperationalBatch from '../src/models/OperationalBatch.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import Budget from '../src/models/Budget.js';
import BranchGroup from '../src/models/BranchGroup.js';
import ServiceChargeOther from '../src/models/ServiceChargeOther.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';

describe('Unit-Wise Nature-Based Auto-Generated Master Codes (MPWPCL Scope)', () => {
  let token;
  let companyId;
  let jamaniBranch;
  let anuppurBranch;
  let itarsiBranch;
  let expenseGroup;
  let cashLedger;
  let expenseLedger;
  let paymentVoucherType;

  // Shared records across sequential tests
  let empJam1;
  let empJam2;
  let partyBoth;
  let jamCostCentre;
  let jamWarehouse;
  let sharedStockItem;
  let sharedUom;
  let sharedCategory;

  before(async () => {
    const isolatedUri = env.mongodbUri
      ? env.mongodbUri.replace(/(\/[^/?]+)(\?|$)/, '/fids_accounting_erp_test$2')
      : undefined;
    if (mongoose.connection.readyState !== 1) {
      await connectDB(isolatedUri);
    }
    await ensureDefaultRoles();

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
    token = generateToken(superAdmin);

    const company = await Company.create({
      name: `MPWPCL Code Test Corp ${Date.now()}`,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      baseCurrencySymbol: '₹',
      formalName: 'INR',
      status: 'active',
    });
    companyId = company._id;

    await seedCompanyPredefinedGroups(companyId);
    await seedCompanyPredefinedLedgers(companyId);
    await seedCompanyPredefinedVoucherTypes(companyId);

    // Create existing MPWPCL Branches/Units (Jamani, Anuppur, Itarsi)
    jamaniBranch = await Branch.create({
      company: companyId,
      name: 'Jamani Breeder Unit',
      code: 'JAM',
      city: 'Jamani',
      state: 'Madhya Pradesh',
      status: 'active',
    });

    anuppurBranch = await Branch.create({
      company: companyId,
      name: 'Anuppur Hatchery Branch',
      code: 'ANP',
      city: 'Anuppur',
      state: 'Madhya Pradesh',
      status: 'active',
    });

    itarsiBranch = await Branch.create({
      company: companyId,
      name: 'Itarsi Feed Plant',
      code: 'ITS',
      city: 'Itarsi',
      state: 'Madhya Pradesh',
      status: 'active',
    });

    expenseGroup = await AccountingGroup.findOne({ company: companyId, name: 'Indirect Expenses' });
    cashLedger = await Ledger.findOne({ company: companyId, name: 'Cash' });
    paymentVoucherType = await VoucherType.findOne({ company: companyId, name: 'Payment' });

    const expRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Feed & Hatchery Operations Expense',
        group: expenseGroup._id,
        accountType: 'General Ledger',
        autoGenerateCode: true,
      });
    assert.equal(expRes.status, 201);
    expenseLedger = expRes.body.data.ledger;
  });

  after(async () => {
    if (companyId) {
      await Promise.all([
        Transaction.deleteMany({ company: companyId }),
        Voucher.deleteMany({ company: companyId }),
        VoucherType.deleteMany({ company: companyId }),
        Employee.deleteMany({ companyId }),
        OperationalBatch.deleteMany({ company: companyId }),
        Vendor.deleteMany({ companyId }),
        Warehouse.deleteMany({ company: companyId }),
        StockItem.deleteMany({ company: companyId }),
        UnitOfMeasurement.deleteMany({ company: companyId }),
        ItemCategory.deleteMany({ company: companyId }),
        CostCentre.deleteMany({ company: companyId }),
        CostCategory.deleteMany({ company: companyId }),
        Budget.deleteMany({ company: companyId }),
        BranchGroup.deleteMany({ company: companyId }),
        ServiceChargeOther.deleteMany({ company: companyId }),
        TdsConfiguration.deleteMany({ company: companyId }),
        Ledger.deleteMany({ company: companyId }),
        AccountingGroup.deleteMany({ company: companyId }),
        Branch.deleteMany({ company: companyId }),
        MasterSequence.deleteMany({ companyId }),
        Company.findByIdAndDelete(companyId),
      ]);
    }
    await disconnectDB();
  });

  test('1. Multiple employees with the same name in one unit receive unique sequential codes', async () => {
    const res1 = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Rajesh Kumar',
        branchId: jamaniBranch._id,
        designation: 'Supervisor',
      });
    assert.equal(res1.status, 201);
    empJam1 = res1.body.data.employee || res1.body.data;
    assert.equal(empJam1.code, 'JAM-EMP-001');

    const res2 = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Rajesh Kumar',
        branchId: jamaniBranch._id,
        designation: 'Operator',
      });
    assert.equal(res2.status, 201);
    empJam2 = res2.body.data.employee || res2.body.data;
    assert.equal(empJam2.code, 'JAM-EMP-002');
    assert.notEqual(empJam1.code, empJam2.code);
    assert.equal(empJam1.code.includes('RAJESH'), false);
  });

  test('2. Employees with the same name in different units receive unit-specific codes', async () => {
    const anpRes = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Rajesh Kumar',
        branchId: anuppurBranch._id,
      });
    assert.equal(anpRes.status, 201);
    assert.equal((anpRes.body.data.employee || anpRes.body.data).code, 'ANP-EMP-001');

    const itsRes = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Rajesh Kumar',
        branchId: itarsiBranch._id,
      });
    assert.equal(itsRes.status, 201);
    assert.equal((itsRes.body.data.employee || itsRes.body.data).code, 'ITS-EMP-001');
  });

  test('3. Independent sequence counters are maintained for different units', async () => {
    const [jam3, anp2, its2] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyId}/employees`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fullName: 'Suresh Verma', branchId: jamaniBranch._id }),
      request(app)
        .post(`/api/companies/${companyId}/employees`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fullName: 'Mahesh Tiwari', branchId: anuppurBranch._id }),
      request(app)
        .post(`/api/companies/${companyId}/employees`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fullName: 'Dinesh Patel', branchId: itarsiBranch._id }),
    ]);

    assert.equal((jam3.body.data.employee || jam3.body.data).code, 'JAM-EMP-003');
    assert.equal((anp2.body.data.employee || anp2.body.data).code, 'ANP-EMP-002');
    assert.equal((its2.body.data.employee || its2.body.data).code, 'ITS-EMP-002');

    const [nextJam, nextAnp, nextIts] = await Promise.all([
      request(app)
        .get(`/api/companies/${companyId}/employees/next-code?branchId=${jamaniBranch._id}`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/companies/${companyId}/employees/next-code?branchId=${anuppurBranch._id}`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/companies/${companyId}/employees/next-code?branchId=${itarsiBranch._id}`)
        .set('Authorization', `Bearer ${token}`),
    ]);

    assert.equal(nextJam.body.data.nextCode, 'JAM-EMP-004');
    assert.equal(nextAnp.body.data.nextCode, 'ANP-EMP-003');
    assert.equal(nextIts.body.data.nextCode, 'ITS-EMP-003');
  });

  test('4. Independent counters across master types (unit-wise and organization-level)', async () => {
    // Warehouse (Jamani)
    const whRes = await request(app)
      .post(`/api/companies/${companyId}/inventory/warehouses`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Jamani Main Cold Store', branch: jamaniBranch._id });
    assert.equal(whRes.status, 201);
    jamWarehouse = whRes.body.data.warehouse;
    assert.equal(jamWarehouse.code, 'JAM-WH-001');

    // Cost Category (Org-level) + Cost Centre (Jamani)
    const ccatRes = await request(app)
      .post(`/api/companies/${companyId}/cost-categories`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Poultry Farms', autoGenerateCode: true });
    assert.equal(ccatRes.status, 201);
    assert.equal(ccatRes.body.data.category.code, 'CCAT-001');

    const ccRes = await request(app)
      .post(`/api/companies/${companyId}/cost-centres`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Breeder Shed A',
        category: ccatRes.body.data.category._id,
        branch: jamaniBranch._id,
        autoGenerateCode: true,
      });
    assert.equal(ccRes.status, 201);
    jamCostCentre = ccRes.body.data.centre;
    assert.equal(jamCostCentre.code, 'JAM-CC-001');

    // Operational Batch / Flock (Jamani)
    const batRes = await request(app)
      .post(`/api/companies/${companyId}/operational-batches`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'April Breeder Cycle',
        batchType: 'Breeder Flock',
        branch: jamaniBranch._id,
      });
    assert.equal(batRes.status, 201);
    assert.equal(batRes.body.data.batch.code, 'JAM-BAT-001');

    // Accounting Group (Common org-level)
    const grpRes = await request(app)
      .post(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Poultry Feed Supplies',
        nature: 'Expenses',
        autoGenerateCode: true,
      });
    assert.equal(grpRes.status, 201);
    assert.match(grpRes.body.data.group.code, /^GRP-\d{3}$/);

    // Service Charge Other (Jamani unit-wise)
    const scoRes = await request(app)
      .post(`/api/companies/${companyId}/service-charges-others`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        serviceName: 'Hatchery Sanitation',
        branch: jamaniBranch._id,
        expenseAccount: expenseLedger._id,
        autoGenerateCode: true,
      });
    assert.equal(scoRes.status, 201);
    assert.equal(scoRes.body.data.serviceCode, 'JAM-SCO-0001');

    // Budget (Org-level) & BranchGroup (Org-level)
    const [bdgRes, bgrpRes] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyId}/budgets`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'FY 2026-27 Breeder Budget',
          financialYear: '2026-2027',
          startDate: '2026-04-01',
          endDate: '2027-03-31',
          autoGenerateCode: true,
        }),
      request(app)
        .post(`/api/companies/${companyId}/branch-groups`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Hatchery & Breeder Zone',
          branches: [jamaniBranch._id, anuppurBranch._id],
          autoGenerateCode: true,
        }),
    ]);
    assert.equal(bdgRes.status, 201);
    assert.equal(bdgRes.body.data.budget.code, 'BDG-001');
    assert.equal(bgrpRes.status, 201);
    assert.equal(bgrpRes.body.data.group.code, 'BGRP-001');
  });

  test('5. Same party acting as Customer and Supplier keeps a single record and single code', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${companyId}/vendors`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        vendorName: 'Narmada Agro Traders',
        branchId: anuppurBranch._id,
        partyRole: 'Both',
        gstRegistrationType: 'Unregistered',
      });
    assert.equal(createRes.status, 201);
    partyBoth = createRes.body.data;
    assert.equal(partyBoth.vendorCode, 'ANP-PTY-001');
    assert.equal(partyBoth.partyRole, 'Both');

    const [asSupplier, asCustomer] = await Promise.all([
      request(app)
        .get(`/api/companies/${companyId}/vendors?partyRole=Supplier`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/companies/${companyId}/vendors?partyRole=Customer`)
        .set('Authorization', `Bearer ${token}`),
    ]);

    assert.equal(asSupplier.status, 200);
    assert.equal(asCustomer.status, 200);
    const supMatch = asSupplier.body.data.vendors.find((v) => v._id === partyBoth._id);
    const custMatch = asCustomer.body.data.vendors.find((v) => v._id === partyBoth._id);
    assert.ok(supMatch);
    assert.ok(custMatch);
    assert.equal(supMatch.vendorCode, custMatch.vendorCode);
  });

  test('6. Common org-level Stock Item and shared Ledgers are reused across units without duplication', async () => {
    const itsWhRes = await request(app)
      .post(`/api/companies/${companyId}/inventory/warehouses`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Itarsi Pellet Godown', branch: itarsiBranch._id });
    assert.equal(itsWhRes.status, 201);
    assert.equal(itsWhRes.body.data.warehouse.code, 'ITS-WH-001');

    const uomRes = await request(app)
      .post(`/api/companies/${companyId}/inventory/uoms`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Kilograms', symbol: 'KG' });
    assert.equal(uomRes.status, 201);
    sharedUom = uomRes.body.data.uom;
    assert.equal(sharedUom.code, 'UOM-001');

    const catRes = await request(app)
      .post(`/api/companies/${companyId}/inventory/categories`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Poultry Feed' });
    assert.equal(catRes.status, 201);
    sharedCategory = catRes.body.data.category;
    assert.equal(sharedCategory.code, 'ICAT-001');

    const itemRes = await request(app)
      .post(`/api/companies/${companyId}/inventory/stock-items`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Broiler Starter Crumble',
        uom: sharedUom._id,
        category: sharedCategory._id,
        defaultWarehouse: jamWarehouse._id,
        openingQty: 500,
        openingRate: 42,
      });
    assert.equal(itemRes.status, 201);
    sharedStockItem = itemRes.body.data.item;
    assert.equal(sharedStockItem.code, 'ITM-001');

    // Verify only 1 StockItem exists even though usable across Jamani & Itarsi units
    const listRes = await request(app)
      .get(`/api/companies/${companyId}/inventory/stock-items`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.items.length, 1);
    assert.equal(listRes.body.data.items[0].code, 'ITM-001');
  });

  test('7. Concurrent creation requests allocate distinct, collision-free sequential codes', async () => {
    const empPromises = Array.from({ length: 10 }, (_, idx) =>
      request(app)
        .post(`/api/companies/${companyId}/employees`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          fullName: 'Concurrent Worker',
          branchId: jamaniBranch._id,
          designation: `Shift ${idx + 1}`,
        })
    );

    const empResponses = await Promise.all(empPromises);
    for (const r of empResponses) {
      assert.equal(r.status, 201);
    }

    const empCodes = empResponses.map((r) => (r.body.data.employee || r.body.data).code).sort();
    assert.equal(new Set(empCodes).size, 10);
    assert.equal(empCodes[0], 'JAM-EMP-004');
    assert.equal(empCodes[9], 'JAM-EMP-013');

    const itemPromises = Array.from({ length: 5 }, (_, idx) =>
      request(app)
        .post(`/api/companies/${companyId}/inventory/stock-items`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: `Feed Variant ${idx + 1}`,
          uom: sharedUom._id,
          category: sharedCategory._id,
        })
    );
    const itemResponses = await Promise.all(itemPromises);
    for (const r of itemResponses) {
      assert.equal(r.status, 201);
    }
    const itemCodes = itemResponses.map((r) => r.body.data.item.code).sort();
    assert.equal(new Set(itemCodes).size, 5);
    assert.equal(itemCodes[0], 'ITM-002');
    assert.equal(itemCodes[4], 'ITM-006');
  });

  test('8. Editing an existing record preserves its saved code and rejects manual code changes', async () => {
    // Valid edit of non-code fields
    const editEmpRes = await request(app)
      .put(`/api/companies/${companyId}/employees/${empJam1._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Rajesh Kumar Senior',
        branchId: anuppurBranch._id, // Phase 1 rule: code never mutates on edit/reassignment
        designation: 'Plant Lead',
      });
    assert.equal(editEmpRes.status, 200);
    const updatedEmp = editEmpRes.body.data.employee || editEmpRes.body.data;
    assert.equal(updatedEmp.fullName, 'Rajesh Kumar Senior');
    assert.equal(updatedEmp.code, 'JAM-EMP-001');

    // Attempted manual code alteration must be rejected
    const tamperEmpRes = await request(app)
      .put(`/api/companies/${companyId}/employees/${empJam1._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ employeeCode: 'ANP-EMP-999' });
    assert.equal(tamperEmpRes.status, 400);

    // Same immutability check for CostCentre & Party
    const editCcRes = await request(app)
      .patch(`/api/companies/${companyId}/cost-centres/${jamCostCentre._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Breeder Shed A Updated' });
    assert.equal(editCcRes.status, 200);
    assert.equal(editCcRes.body.data.centre.code, 'JAM-CC-001');

    const tamperPartyRes = await request(app)
      .put(`/api/companies/${companyId}/vendors/${partyBoth._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ vendorCode: 'CUSTOM-001' });
    assert.equal(tamperPartyRes.status, 400);
  });

  test('9. Deleting a record never allows its code sequence to be reused', async () => {
    const delEmpRes = await request(app)
      .delete(`/api/companies/${companyId}/employees/${empJam2._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(delEmpRes.status, 200);

    const newEmpRes = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Replacement Employee',
        branchId: jamaniBranch._id,
      });
    assert.equal(newEmpRes.status, 201);
    assert.equal((newEmpRes.body.data.employee || newEmpRes.body.data).code, 'JAM-EMP-014');

    const delWhRes = await request(app)
      .delete(`/api/companies/${companyId}/inventory/warehouses/${jamWarehouse._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(delWhRes.status, 200);

    const newWhRes = await request(app)
      .post(`/api/companies/${companyId}/inventory/warehouses`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Jamani Secondary Godown', branch: jamaniBranch._id });
    assert.equal(newWhRes.status, 201);
    assert.equal(newWhRes.body.data.warehouse.code, 'JAM-WH-002');
  });

  test('10. Existing accounting voucher functionality works and backfill leaves existing codes untouched', async () => {
    const voucherRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        voucherType: paymentVoucherType._id,
        branch: jamaniBranch._id,
        date: '2026-05-15',
        narration: 'Breeder shed electricity bill payment',
        status: 'posted',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 12500 },
          { ledger: cashLedger._id, type: 'Cr', amount: 12500 },
        ],
      });
    assert.equal(voucherRes.status, 201);
    assert.equal(voucherRes.body.data.voucher.status, 'posted');
    assert.equal(voucherRes.body.data.voucher.totalDebit, 12500);
    assert.equal(voucherRes.body.data.voucher.totalCredit, 12500);

    // Ensure safe backfill dryRun/live never modifies existing company codes
    const backfillRes = await runCodeBackfillAndVerify({ dryRun: false });
    assert.equal(backfillRes.duplicateAuditBefore.totalDuplicates, 0);
    assert.equal(backfillRes.backfill.totalUpdated, 0);

    const persistedItem = await StockItem.findById(sharedStockItem._id).lean();
    assert.equal(persistedItem.code, 'ITM-001');
  });

  test('11. Branch auto-generated codes: preview, collision resolution, concurrency, immutability, and downstream EMP codes', async () => {
    // 1. Preview next branch code from name
    const previewRes = await request(app)
      .get(`/api/companies/${companyId}/branches/next-code?name=${encodeURIComponent('Bhopal Breeder Unit')}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.nextCode, 'BHO-001');
    assert.equal(previewRes.body.data.prefix, 'BHO');

    // 2. Create first branch -> persists BHO-001
    const b1Res = await request(app)
      .post(`/api/companies/${companyId}/branches`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bhopal Breeder Unit', city: 'Bhopal', state: 'Madhya Pradesh', autoGenerateCode: true });
    assert.equal(b1Res.status, 201);
    const b1 = b1Res.body.data.branch;
    assert.equal(b1.code, 'BHO-001');

    // 3. Create second branch with same derived prefix -> resolves collision cleanly to BHO-002
    const b2Res = await request(app)
      .post(`/api/companies/${companyId}/branches`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bhopal Feed Plant', city: 'Bhopal', state: 'Madhya Pradesh', autoGenerateCode: true });
    assert.equal(b2Res.status, 201);
    const b2 = b2Res.body.data.branch;
    assert.equal(b2.code, 'BHO-002');

    // 4. Concurrent creations sharing prefix -> atomic unique sequence GWA-001..003
    const concRes = await Promise.all([
      request(app)
        .post(`/api/companies/${companyId}/branches`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gwalior Hatchery North', autoGenerateCode: true }),
      request(app)
        .post(`/api/companies/${companyId}/branches`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gwalior Hatchery South', autoGenerateCode: true }),
      request(app)
        .post(`/api/companies/${companyId}/branches`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Gwalior Feed Mill', autoGenerateCode: true }),
    ]);
    for (const r of concRes) {
      assert.equal(r.status, 201);
    }
    const gwaCodes = concRes.map((r) => r.body.data.branch.code).sort();
    assert.deepEqual(gwaCodes, ['GWA-001', 'GWA-002', 'GWA-003']);

    // 5. Editing branch name preserves existing code; manual code tampering rejected
    const editRes = await request(app)
      .patch(`/api/branches/${b1._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bhopal Renamed Breeder Division' });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.branch.name, 'Bhopal Renamed Breeder Division');
    assert.equal(editRes.body.data.branch.code, 'BHO-001');

    const tamperRes = await request(app)
      .patch(`/api/branches/${b1._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'NEW-999' });
    assert.equal(tamperRes.status, 400);

    // 6. Deleting BHO-002 and creating another Bhopal branch never reuses BHO-002 -> gets BHO-003
    const delRes = await request(app)
      .delete(`/api/branches/${b2._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(delRes.status, 200);

    const b3Res = await request(app)
      .post(`/api/companies/${companyId}/branches`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bhopal Cold Store', autoGenerateCode: true });
    assert.equal(b3Res.status, 201);
    const b3 = b3Res.body.data.branch;
    assert.equal(b3.code, 'BHO-003');

    // 7. Downstream unit-wise masters use the auto-generated branch prefix cleanly without collision
    const empB1Res = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Bhopal Unit Worker', branchId: b1._id });
    assert.equal(empB1Res.status, 201);
    assert.equal(empB1Res.body.data.employeeCode, 'BHO-EMP-001');

    const empB3Res = await request(app)
      .post(`/api/companies/${companyId}/employees`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Bhopal Cold Store Worker', branchId: b3._id });
    assert.equal(empB3Res.status, 201);
    assert.equal(empB3Res.body.data.employeeCode, 'BHO003-EMP-001');
  });
});

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Voucher from '../src/models/Voucher.js';
import VoucherType from '../src/models/VoucherType.js';
import StockItem from '../src/models/StockItem.js';
import Warehouse from '../src/models/Warehouse.js';
import BreederFlock from '../src/models/BreederFlock.js';
import BreederDailyLog from '../src/models/BreederDailyLog.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_stage_reports_test';
const TEST_PASS = 'StageReportPass123!';

describe('Breeder Enhancements – Bird Stages, Culling Traceability, Strict Dispatch Reconciliation & Consolidated Reports', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let farmBranchId;
  let hatcheryBranchId;

  let fullSupToken;
  let reportOnlySupToken;
  let accountantToken;

  let shedBroodId;
  let shedLayerId;
  let breedId;

  let flock1Id; // Transitions Brooding -> Growing -> Layering
  let flock2Id; // Stays in Brooding

  let feedItemId;
  let godownId;
  let medicineItemId;
  let voucherId;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    const superAdmin = await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    await superAdmin.populate('roles');
    superAdminToken = generateToken(superAdmin);

    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'MPWPCL Consolidated Test Co',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'External Co B',
        country: 'India',
        state: 'Gujarat',
        city: 'Anand',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    const [farmBr, hatchBr] = await Promise.all([
      Branch.create({ company: companyAId, name: 'Jamani Farm Branch', code: 'BR-JMN', status: 'active' }),
      Branch.create({ company: companyAId, name: 'Bhopal Hatchery Branch', code: 'BR-HTCH', status: 'active' }),
    ]);
    farmBranchId = farmBr._id.toString();
    hatcheryBranchId = hatchBr._id.toString();

    const fullRole = await Role.create({
      name: 'Full Breeder Sup',
      key: `full_stage_rep_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.update',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_production.update',
        'breeder_production.approve',
        'breeder_egg_grading.read',
        'breeder_egg_grading.create',
        'breeder_egg_grading.approve',
        'breeder_vaccination.read',
        'breeder_vaccination.create',
        'breeder_vaccination.approve',
        'breeder_dispatch.read',
        'breeder_dispatch.create',
        'breeder_dispatch.update',
        'breeder_dispatch.approve',
        'breeder_reports.read',
        'breeder_reports.print',
      ],
      status: 'active',
    });

    const reportRole = await Role.create({
      name: 'Report Only Supervisor',
      key: `supervisor_report_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: ['breeder_reports.read'],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Only',
      key: `acc_only_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const [fullUser, repUser, accUser] = await Promise.all([
      User.create({
        name: 'Full Breeder Sup',
        email: 'full.rep@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [fullRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [farmBr._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Report Only Sup',
        email: 'report.rep@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [reportRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Accountant',
        email: 'acc.rep@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [accRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
    ]);

    await Promise.all([fullUser.populate('roles'), repUser.populate('roles'), accUser.populate('roles')]);
    fullSupToken = generateToken(fullUser);
    reportOnlySupToken = generateToken(repUser);
    accountantToken = generateToken(accUser);

    // Seed Breed & 2 Sheds
    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ breedName: 'Cobb 430Y' });
    assert.equal(breedRes.status, 201);
    breedId = breedRes.body.data._id;

    const [s1, s2] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({ shedName: 'Brooder House 1', branch_id: farmBranchId, shedType: 'Deep Litter', capacityBirds: 3000, status: 'active' }),
      request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({ shedName: 'Layer House 2', branch_id: farmBranchId, shedType: 'Cage', capacityBirds: 3000, status: 'active' }),
    ]);
    assert.equal(s1.status, 201);
    assert.equal(s2.status, 201);
    shedBroodId = s1.body.data._id;
    shedLayerId = s2.body.data._id;

    // Seed Inventory StockItems, Warehouse, and Accounting Voucher (for culling traceability test)
    const grp = await AccountingGroup.create({ company: companyAId, name: 'Direct Income', nature: 'Income' });
    const [cashLed, salesLed, wh, fi, med] = await Promise.all([
      Ledger.create({ company: companyAId, name: 'Cash Account', code: 'CASH-01', group: grp._id, accountType: 'Cash' }),
      Ledger.create({ company: companyAId, name: 'Culled Bird Sales', code: 'SALE-CULL', group: grp._id, accountType: 'General Ledger' }),
      Warehouse.create({ company: companyAId, branch: farmBranchId, name: 'Jamani Feed Store', code: 'WH-JMN', status: 'active' }),
      StockItem.create({ company: companyAId, name: 'Layer Pellet Feed', code: 'FEED-LAY', currentStock: 5000, status: 'active' }),
      StockItem.create({ company: companyAId, name: 'NDV Lasota Vaccine', code: 'VAC-NDV', currentStock: 2000, status: 'active' }),
    ]);
    godownId = wh._id.toString();
    feedItemId = fi._id.toString();
    medicineItemId = med._id.toString();

    let salesVt = await VoucherType.findOne({ company: companyAId, name: 'Sales' });
    if (!salesVt) {
      salesVt = await VoucherType.create({
        company: companyAId,
        name: 'Sales',
        category: 'Sales',
        nature: 'Accounting',
      });
    }

    const vch = await Voucher.create({
      company: companyAId,
      voucherNumber: 'SLS-2026-009',
      voucherType: salesVt._id,
      date: new Date('2026-12-10T12:00:00Z'),
      entries: [
        { ledger: cashLed._id, type: 'Dr', amount: 1500 },
        { ledger: salesLed._id, type: 'Cr', amount: 1500 },
      ],
      totalDebit: 1500,
      totalCredit: 1500,
      status: 'posted',
    });
    voucherId = vch._id.toString();
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Flock Master Bird Stage categorization (Brooding/Growing/Layering) & immutable stageHistory transitions', async () => {
    // Reject invalid stage name
    const badStageRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Invalid Stage Batch',
        breed: breedId,
        shed: shedLayerId,
        housing_date: '2026-10-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        bird_stage: 'AdultInvalid',
      });
    assert.equal(badStageRes.status, 400);

    // Create flock1 starting in Brooding on 2026-10-01
    const f1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Main Layer Flock',
        breed: breedId,
        shed: shedLayerId,
        housing_date: '2026-10-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        bird_stage: 'Brooding',
      });
    assert.equal(f1Res.status, 201);
    flock1Id = f1Res.body.data._id;
    assert.equal(f1Res.body.data.bird_stage, 'Brooding');
    assert.equal(f1Res.body.data.stageHistory.length, 1);
    assert.equal(f1Res.body.data.stageHistory[0].effectiveDateKey, '2026-10-01');

    // Create flock2 remaining in Brooding
    const f2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'New Chick Flock',
        breed: breedId,
        shed: shedBroodId,
        housing_date: '2026-12-01',
        opening_female_count: 500,
        opening_male_count: 50,
        bird_stage: 'Brooding',
      });
    assert.equal(f2Res.status, 201);
    flock2Id = f2Res.body.data._id;

    // Transition flock1 Brooding -> Growing on 2026-11-01
    const tr1 = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}/transition-stage`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ bird_stage: 'Growing', effectiveDate: '2026-11-01', remarks: 'Moved to grower phase' });
    assert.equal(tr1.status, 200);
    assert.equal(tr1.body.data.bird_stage, 'Growing');
    assert.equal(tr1.body.data.stageHistory.length, 2);

    // Reject regression date earlier than 2026-11-01
    const badEffDate = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}/transition-stage`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ bird_stage: 'Layering', effectiveDate: '2026-10-15' });
    assert.equal(badEffDate.status, 400);

    // Transition flock1 Growing -> Layering on 2026-12-10
    const tr2 = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}/transition-stage`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ bird_stage: 'Layering', effectiveDate: '2026-12-10', remarks: 'Entered lay house' });
    assert.equal(tr2.status, 200);
    assert.equal(tr2.body.data.bird_stage, 'Layering');
    assert.equal(tr2.body.data.stageHistory.length, 3);
    // Verify earlier history entries are preserved untouched
    assert.equal(tr2.body.data.stageHistory[0].stage, 'Brooding');
    assert.equal(tr2.body.data.stageHistory[1].stage, 'Growing');
    assert.equal(tr2.body.data.stageHistory[2].stage, 'Layering');
  });

  test('2. Daily Shed Performance stage counts, additions, culling disposition, sales traceability & idempotency', async () => {
    // Check /opening-counts auto-resolves Layering for 2026-12-10
    const openRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs/opening-counts?shedId=${shedLayerId}&flockId=${flock1Id}&logDate=2026-12-10`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(openRes.status, 200);
    assert.equal(openRes.body.data.birdStage, 'Layering');
    assert.equal(openRes.body.data.openingFemale, 1000);
    assert.equal(openRes.body.data.openingMale, 100);

    // Outflows exceeding opening + additions must be rejected
    const excessRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: shedLayerId,
        flock: flock1Id,
        openingFemale: 1000,
        openingMale: 100,
        additionsFemale: 0,
        mortalityFemale: 900,
        cullingFemale: 50,
        salesFemale: 60,
      });
    assert.equal(excessRes.status, 400);

    // Day 1 Log (2026-12-10): additions +10F, mortality 2F/1M, culling 3F Sold (linked to Accounting Voucher SLS-2026-009)
    // Closing: 1000 + 10 - 2 - 3 = 1005F, 100 - 1 = 99M
    const day1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: shedLayerId,
        flock: flock1Id,
        birdStage: 'Layering',
        additionsFemale: 10,
        mortalityFemale: 2,
        mortalityMale: 1,
        cullingFemale: 3,
        cullingDisposition: 'Sold',
        culledSaleVoucher: voucherId,
        culledSaleRef: 'SLS-2026-009',
        avgFemaleWeightGrams: 1850,
        avgMaleWeightGrams: 2450,
      });
    assert.equal(day1Res.status, 201);
    const day1Id = day1Res.body.data._id;
    assert.equal(day1Res.body.data.closingFemale, 1005);
    assert.equal(day1Res.body.data.closingMale, 99);
    assert.equal(day1Res.body.data.cullingDisposition, 'Sold');

    // Approve Day 1 and verify Flock live counts sync ONCE
    const approve1 = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${day1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approve1.status, 200);
    assert.equal(approve1.body.data.birdMovementApplied, true);

    const flockAfterDay1 = await BreederFlock.findById(flock1Id).lean();
    assert.equal(flockAfterDay1.liveFemaleCount, 1005);
    assert.equal(flockAfterDay1.liveMaleCount, 99);

    // Re-approving must return 409 and NOT apply movement twice
    const reApprove = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${day1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(reApprove.status, 409);

    // Day 2 Log (2026-12-11): opening auto-carried from Day 1 closing (1005F / 99M)
    // Mortality 5F, direct sales 5F -> Closing 995F / 99M
    const day2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-11',
        shed: shedLayerId,
        flock: flock1Id,
        mortalityFemale: 5,
        salesFemale: 5,
      });
    assert.equal(day2Res.status, 201);
    assert.equal(day2Res.body.data.openingFemale, 1005);
    assert.equal(day2Res.body.data.closingFemale, 995);

    const approve2 = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${day2Res.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approve2.status, 200);

    // Also verify stageSummary in daily-logs list
    const listLogsRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(listLogsRes.status, 200);
    assert.equal(listLogsRes.body.data.stageSummary.Layering, 995 + 99);
    assert.equal(listLogsRes.body.data.stageSummary.Brooding, 500 + 50);
  });

  test('3. Hatching Egg Dispatch strict Breakage Count reconciliation (Received + Breakage = Dispatched)', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: flock1Id,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-11',
        quantityDispatched: 1000,
        challanRef: 'CH-REP-001',
      });
    assert.equal(createRes.status, 201);
    const dspId = createRes.body.data._id;

    // Entering Received + Breakage < Dispatched (900 + 50 = 950 != 1000) must fail
    const shortRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dspId}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantityReceived: 900, transitBreakage: 50 });
    assert.equal(shortRes.status, 400);

    // Entering Received + Breakage > Dispatched (990 + 20 = 1010 != 1000) must fail
    const overRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dspId}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantityReceived: 990, breakageCount: 20 });
    assert.equal(overRes.status, 400);

    // Exact equality (985 + 15 = 1000) passes
    const okRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dspId}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantityReceived: 985, breakageCount: 15 });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.data.transitBreakage, 15);
    assert.equal(okRes.body.data.transit_breakage, 15);
    assert.equal(okRes.body.data.reconciliationCompleted, true);
    assert.equal(okRes.body.data.pendingReconciliation, 0);

    // Approve dispatch 1
    const appRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/dispatches/${dspId}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(appRes.status, 200);

    // Create & approve second pending dispatch (500 eggs pending reconciliation) on 2026-12-11
    const create2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: flock1Id,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-11',
        quantityDispatched: 500,
        challanRef: 'CH-REP-002',
      });
    assert.equal(create2.status, 201);
    await request(app)
      .patch(`/api/companies/${companyAId}/breeder/dispatches/${create2.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
  });

  test('4. Consolidated Single-Date & Date-Range Breeder Reports reconcile with real MongoDB records & enforce RBAC', async () => {
    // Seed approved Feed Detail, Egg Grading, and Vaccination on 2026-12-10 / 2026-12-11
    const logDay1 = await BreederDailyLog.findOne({ company: companyAId, logDateKey: '2026-12-10' }).lean();
    const logDay2 = await BreederDailyLog.findOne({ company: companyAId, logDateKey: '2026-12-11' }).lean();

    const feedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: logDay1._id, feedItem: feedItemId, godown: godownId, quantity: 145, unit: 'Kg' });
    assert.equal(feedRes.status, 201);
    await request(app)
      .patch(`/api/companies/${companyAId}/breeder/feed-details/${feedRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);

    const gradRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: logDay2._id,
        hatchingEggs: 750,
        commercialTableEggs: 120,
        crackedEggs: 20,
        wasteEggs: 10,
      });
    assert.equal(gradRes.status, 201);
    await request(app)
      .patch(`/api/companies/${companyAId}/breeder/egg-gradings/${gradRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);

    const vaccRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: flock1Id,
        medicineItem: medicineItemId,
        administeredDate: '2026-12-11',
        doseQuantity: 1000,
        unit: 'Doses',
      });
    assert.equal(vaccRes.status, 201);
    await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${vaccRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);

    // Security checks: Accountant & cross-company blocked (403); integrated Super Admin allowed (200)
    const [accRep, saRep, crossRep] = await Promise.all([
      request(app).get(`/api/companies/${companyAId}/breeder/reports/consolidated`).set('Authorization', `Bearer ${accountantToken}`),
      request(app).get(`/api/companies/${companyAId}/breeder/reports/consolidated`).set('Authorization', `Bearer ${superAdminToken}`),
      request(app).get(`/api/companies/${companyBId}/breeder/reports/consolidated`).set('Authorization', `Bearer ${fullSupToken}`),
    ]);
    assert.equal(accRep.status, 403);
    assert.equal(saRep.status, 200);
    assert.equal(crossRep.status, 403);

    // Date-range report (2026-12-10 to 2026-12-11) accessed by Report-Only Supervisor
    const rangeRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/reports/consolidated?fromDate=2026-12-10&toDate=2026-12-11`)
      .set('Authorization', `Bearer ${reportOnlySupToken}`);
    assert.equal(rangeRes.status, 200);
    const r = rangeRes.body.data;

    // Header
    assert.equal(r.header.unitName, 'JAMANI BREEDER UNIT');
    assert.equal(r.header.reportTitle, 'BREEDER DAILY / PERIODIC REPORT');
    assert.equal(r.header.period.label, '2026-12-10 to 2026-12-11');

    // Section A: Bird Stock Summary across Flock 1 (1100 open + 10 add - 8 mort - 3 cull - 5 sales = 1094) + Flock 2 (550 Brooding)
    const sA = r.sections.birdStockSummary;
    assert.equal(sA.openingBirds, 1650);
    assert.equal(sA.additions, 10);
    assert.equal(sA.mortality, 8);
    assert.equal(sA.culling, 3);
    assert.equal(sA.salesTransfers, 5);
    assert.equal(sA.closingBirdBalance, 1644);
    assert.equal(sA.layeringBirdCount, 1094);
    assert.equal(sA.broodingBirdCount, 550);
    assert.equal(sA.growingBirdCount, 0);
    assert.equal(sA.culledSaleTraceability.length, 1);
    assert.equal(sA.culledSaleTraceability[0].voucherNumber, 'SLS-2026-009');

    // Section B: Weight & Performance (Day 1 weights 1850/2450 present; HDP computed across 2 days: 900 / ((1002.5 + 1000)) = 44.94%)
    const sB = r.sections.birdWeightAndPerformance;
    assert.equal(sB.weightAvailable, true);
    assert.equal(sB.avgFemaleWeightGrams, 1850);
    assert.equal(sB.avgMaleWeightGrams, 2450);
    assert.equal(sB.hdpPct, 44.94);

    // Section C: Feed & Medicine
    const sC = r.sections.feedAndMedicineSummary;
    assert.equal(sC.feedEntryCount, 1);
    assert.equal(sC.feedByItem[0].totalQuantity, 145);
    assert.equal(sC.vaccinationCount, 1);
    assert.equal(sC.vaccinationDetails[0].doseQuantity, 1000);

    // Section D: Egg Production & Grading
    const sD = r.sections.eggProductionAndGrading;
    assert.equal(sD.totalEggsCollected, 900);
    assert.equal(sD.hatchingEggs, 750);
    assert.equal(sD.commercialTableEggs, 120);
    assert.equal(sD.crackedEggs, 20);
    assert.equal(sD.wasteEggs, 10);

    // Section E: Hatching Egg Dispatch (1000 reconciled + 500 pending = 1500 dispatched, 985 received, 15 breakage, 500 pending)
    const sE = r.sections.hatchingEggDispatch;
    assert.equal(sE.totalDispatched, 1500);
    assert.equal(sE.totalReceived, 985);
    assert.equal(sE.totalBreakage, 15);
    assert.equal(sE.pendingReconciliation, 500);

    // Section F: Inventory balances honestly marked unavailable until Inventory module integration
    assert.equal(r.sections.closingStockBalance.eggBalance.available, false);
    assert.equal(r.sections.closingStockBalance.feedAndMedicineStockBalance.available, false);

    // Single-date report (2026-12-10 only) with Shed filter (shedLayerId) -> verifies opening/closing + unavailable HDP when no grading on 12-10
    const singleRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/reports/consolidated?date=2026-12-10&shedId=${shedLayerId}`)
      .set('Authorization', `Bearer ${reportOnlySupToken}`);
    assert.equal(singleRes.status, 200);
    const single = singleRes.body.data;
    assert.equal(single.sections.birdStockSummary.openingBirds, 1100);
    assert.equal(single.sections.birdStockSummary.closingBirdBalance, 1104);
    assert.equal(single.sections.birdWeightAndPerformance.hdpPct, null);
    assert.equal(single.sections.birdWeightAndPerformance.hdpStatus, 'unavailable_no_egg_grading');
  });
});

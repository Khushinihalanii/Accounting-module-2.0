import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { calculateHdpMetrics } from '../src/services/breederDashboardService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_phase4_dashboard_test';
const TEST_PASS = 'DashPass123!';

describe('MPWPCL Breeder Phase 4 – Breeder Home Dashboard API & Calculations', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let supervisorToken;
  let supervisorNoPermToken;
  let accountantToken;
  let branchAId;

  let breedWithStdId;
  let breedWithoutStdId;
  let activeFlockId;
  let unconfiguredFlockId;
  let closedFlockId;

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
        name: 'Jamani MPWPCL Poultry A',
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
        name: 'External Poultry Co B',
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

    const branchA = await Branch.create({
      company: companyAId,
      name: 'Jamani Central Farm',
      code: 'BR-JAM-01',
      status: 'active',
    });
    branchAId = branchA._id.toString();

    const supRole = await Role.create({
      name: 'Breeder Supervisor',
      key: `breeder_supervisor_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_masters.update',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_sheds.update',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.update',
        'breeder_flocks.approve',
        'breeder_production.read',
        'breeder_egg_grading.read',
        'breeder_reports.read',
      ],
      status: 'active',
    });

    const supNoPermRole = await Role.create({
      name: 'Restricted Supervisor',
      key: `restricted_supervisor_${companyAId}`,
      code: 'SUP_RESTRICTED',
      company: companyAId,
      permissions: ['dashboard.read'],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Role',
      key: `acc_role_${companyAId}`,
      code: 'ACCOUNTANT',
      company: companyAId,
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const supUser = await User.create({
      name: 'Jamani Supervisor',
      email: 'sup.jamani@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA._id],
      allBranchesAccess: true,
      status: 'active',
    });
    await supUser.populate('roles');
    supervisorToken = generateToken(supUser);

    const supNoPermUser = await User.create({
      name: 'No Breeder Perms Sup',
      email: 'sup.noperm@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supNoPermRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await supNoPermUser.populate('roles');
    supervisorNoPermToken = generateToken(supNoPermUser);

    const accUser = await User.create({
      name: 'Accountant User',
      email: 'acc.jamani@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await accUser.populate('roles');
    accountantToken = generateToken(accUser);
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Unit check: strict Female-only HDP % formula and safe zero/missing denominator handling', () => {
    // Normal calculation: (840 / ((1010 + 990)/2)) * 100 = 84%
    const ok = calculateHdpMetrics({ totalEggs: 840, openingLiveHens: 1010, closingLiveHens: 990 });
    assert.equal(ok.averageLiveHens, 1000);
    assert.equal(ok.hdpPct, 84);
    assert.equal(ok.status, 'calculated');

    // Missing denominator returns null without silent 0 or male substitution
    const missing = calculateHdpMetrics({ totalEggs: 500, openingLiveHens: null, closingLiveHens: 990 });
    assert.equal(missing.hdpPct, null);
    assert.equal(missing.status, 'unavailable');

    // Zero denominator handled cleanly without NaN/Infinity
    const zero = calculateHdpMetrics({ totalEggs: 100, openingLiveHens: 0, closingLiveHens: 0 });
    assert.equal(zero.averageLiveHens, 0);
    assert.equal(zero.hdpPct, null);
    assert.equal(zero.status, 'zero_denominator');
  });

  test('2. Security: unauthorized users cannot access Breeder dashboard API while Super Admin & Supervisor can', async () => {
    const unauthRes = await request(app).get(`/api/companies/${companyAId}/breeder/dashboard`);
    assert.equal(unauthRes.status, 401);

    const saRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saRes.status, 403);

    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 403);

    const noPermRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard`)
      .set('Authorization', `Bearer ${supervisorNoPermToken}`);
    assert.equal(noPermRes.status, 403);

    const crossCompanyRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/dashboard`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(crossCompanyRes.status, 403);

    const badDateRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard?date=2026-02-31`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(badDateRes.status, 400);
  });

  test('3. Empty DB state returns honest zeros and empty/unavailable indicators (no fake data)', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard?date=2026-12-14`)
      .set('Authorization', `Bearer ${supervisorToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.kpi.activeSheds, 0);
    assert.equal(data.kpi.activeFlocks, 0);
    assert.equal(data.kpi.liveFemaleBirds, 0);
    assert.equal(data.kpi.liveMaleBirds, 0);
    assert.equal(data.kpi.totalLiveBirds, 0);
    assert.equal(data.kpi.dailyEggs.total, 0);
    assert.equal(data.kpi.hdp.hdpPct, null);
    assert.equal(data.kpi.hdp.status, 'unavailable');
    assert.equal(data.kpi.dailyMortality.total, 0);
    assert.equal(data.kpi.feedConsumptionKg, 0);

    assert.equal(data.availability.hasAnyEggTrendData, false);
    assert.equal(data.availability.hasAnyMortalityTrendData, false);
    assert.equal(data.availability.hasConfiguredStandards, false);
    assert.equal(data.charts.eggProductionTrend.length, 14);
    assert.equal(data.charts.hdpVsStandard.flockComparison.length, 0);
  });

  test('4. Master counts, live birds, date-filtered daily KPIs, active-flock feed, breed standard curve, and empty standard state', async () => {
    // Initialize singleton unit
    const unitRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(unitRes.status, 200);

    // Create 2 breeds: one WITH weekly standards at Week 26, one WITHOUT weekly standards
    const breedStdRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breedName: 'Ross 308 Parent Stock',
        speciesCategory: 'Parent Stock - Broiler',
        maleFemaleRatio: 10,
        layStartWeek: 24,
        peakLayWeek: 32,
        depletionWeek: 66,
        weeklyStandards: [
          { weekNumber: 26, stdHenDayPct: 78.5, stdHatchingEggPct: 86, stdMortalityPct: 0.1 },
          { weekNumber: 27, stdHenDayPct: 82.0, stdHatchingEggPct: 88, stdMortalityPct: 0.1 },
        ],
      });
    assert.equal(breedStdRes.status, 201);
    breedWithStdId = breedStdRes.body.data._id;

    const breedNoStdRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breedName: 'Unconfigured Experimental Strain',
        speciesCategory: 'Other',
        weeklyStandards: [],
      });
    assert.equal(breedNoStdRes.status, 201);
    breedWithoutStdId = breedNoStdRes.body.data._id;

    // Create 3 sheds: 2 active + 1 vacant (should count only 2 active sheds)
    const createdShedIds = [];
    for (const shedPayload of [
      { shedName: 'Laying Shed 1', shedType: 'Deep Litter', capacityBirds: 5000, status: 'active', branch_id: branchAId },
      { shedName: 'Laying Shed 2', shedType: 'Cage', capacityBirds: 5000, status: 'active', branch_id: branchAId },
      { shedName: 'Vacant Shed', shedType: 'Deep Litter', capacityBirds: 1000, status: 'vacant', branch_id: branchAId },
    ]) {
      const sRes = await request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send(shedPayload);
      assert.equal(sRes.status, 201);
      createdShedIds.push(sRes.body.data._id);
    }

    // Create 3 flocks:
    // - Flock 1 (active, Ross 308, placed ~25.5 weeks before 2026-12-14 -> Week 26, openingFemale=1200, updated liveFemale=995, liveMale=105)
    // - Flock 2 (active, Unconfigured breed -> missing breed standard check, liveFemale=500, liveMale=50)
    // - Flock 3 (closed, openingFemale=900, liveFemale=850 -> MUST BE EXCLUDED from activeFlocks, liveBirds, and feed consumption)
    const flock1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Jamani Laying Batch 01',
        shed_id: createdShedIds[0],
        breed: breedWithStdId,
        hatchDate: '2026-06-18', // 2026-12-14 is day 179 -> floor(179/7)+1 = Week 26!
        placementDate: '2026-06-19',
        openingMaleCount: 120,
        openingFemaleCount: 1200,
        liveMaleCount: 105,
        liveFemaleCount: 995,
        lifecycleStage: 'Production / Laying',
      });
    assert.equal(flock1Res.status, 201);
    activeFlockId = flock1Res.body.data._id;

    const flock2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Jamani Batch 02 NoStd',
        shed_id: createdShedIds[1],
        breed: breedWithoutStdId,
        placementDate: '2026-07-01',
        openingMaleCount: 55,
        openingFemaleCount: 520,
        liveMaleCount: 50,
        liveFemaleCount: 500,
        lifecycleStage: 'Pre-Lay',
      });
    assert.equal(flock2Res.status, 201);
    unconfiguredFlockId = flock2Res.body.data._id;

    const flock3Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Closed Old Batch 03',
        shed_id: createdShedIds[2],
        breed: breedWithStdId,
        placementDate: '2025-01-01',
        openingMaleCount: 100,
        openingFemaleCount: 900,
        liveMaleCount: 80,
        liveFemaleCount: 850,
        lifecycleStage: 'Closed',
        status: 'closed',
      });
    assert.equal(flock3Res.status, 201);
    closedFlockId = flock3Res.body.data._id;

    // Insert real operational logs into breeder_daily_logs & breeder_egg_collections across 2 dates:
    // - 2026-12-12: Flock 1 -> openingFemale=1010, mortalityFemale=2, closingFemale=1008 (avg=1009), mortalityMale=1, feed=240kg; Eggs=807
    // - 2026-12-14: Flock 1 -> openingFemale=1005, mortalityFemale=5, cullingFemale=5 -> closing=995 (avg=1000), mortalityMale=2, feed=260kg;
    //               Flock 3 (CLOSED!) -> feed=90kg on 2026-12-14 (must NOT be included in active-flock feed total!)
    //               Eggs on 2026-12-14 for Flock 1: hatching=700, commercial=100, cracked=30, waste=20 => total=850 => HDP = (850 / 1000) * 100 = 85.00%
    const compObjId = new mongoose.Types.ObjectId(companyAId);
    const db = mongoose.connection.db;

    await db.collection('breeder_daily_logs').insertMany([
      {
        company: compObjId,
        logDate: new Date(2026, 11, 12, 10, 0, 0),
        flock: new mongoose.Types.ObjectId(activeFlockId),
        openingFemale: 1010,
        closingFemale: 1008,
        mortalityFemale: 2,
        mortalityMale: 1,
        totalFeedKg: 240,
        status: 'posted',
      },
      {
        company: compObjId,
        logDate: new Date(2026, 11, 14, 10, 0, 0),
        flock: new mongoose.Types.ObjectId(activeFlockId),
        openingFemale: 1005,
        mortalityFemale: 5,
        cullingFemale: 5,
        mortalityMale: 2,
        totalFeedKg: 260,
        status: 'posted',
      },
      {
        company: compObjId,
        logDate: new Date(2026, 11, 14, 11, 0, 0),
        flock: new mongoose.Types.ObjectId(closedFlockId),
        mortalityFemale: 0,
        mortalityMale: 0,
        totalFeedKg: 90,
        status: 'posted',
      },
    ]);

    await db.collection('breeder_egg_collections').insertMany([
      {
        company: compObjId,
        collectionDate: new Date(2026, 11, 12, 9, 0, 0),
        flock: new mongoose.Types.ObjectId(activeFlockId),
        grades: {
          hatchingSettable: 680,
          commercial: 90,
          cracked: 22,
          waste: 15,
        },
        totalEggsCollected: 807,
        status: 'posted',
      },
      {
        company: compObjId,
        collectionDate: new Date(2026, 11, 14, 9, 0, 0),
        flock: new mongoose.Types.ObjectId(activeFlockId),
        grades: {
          hatchingSettable: 700,
          commercial: 80,
          undersize: 20, // commercial group = 80 + 20 = 100
          cracked: 30,
          dirty: 10,
          floorEggs: 5,
          cullRejects: 5, // waste group = 10 + 5 + 5 = 20
        },
        totalEggsCollected: 850,
        status: 'posted',
      },
    ]);

    // Check Selected Date = 2026-12-14
    const res14 = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard?date=2026-12-14&rangeDays=7`)
      .set('Authorization', `Bearer ${supervisorToken}`);

    assert.equal(res14.status, 200);
    const d14 = res14.body.data;

    assert.equal(d14.kpi.activeSheds, 2);
    assert.equal(d14.kpi.totalSheds, 3);
    assert.equal(d14.kpi.activeFlocks, 2);
    // Live birds uses updated live counts (995+500 female, 105+50 male) NOT opening counts (1200+520) and excludes closed flock
    assert.equal(d14.kpi.liveFemaleBirds, 1495);
    assert.equal(d14.kpi.liveMaleBirds, 155);
    assert.equal(d14.kpi.totalLiveBirds, 1650);

    // Daily eggs & grading on 2026-12-14
    assert.equal(d14.kpi.dailyEggs.total, 850);
    assert.equal(d14.kpi.dailyEggs.hatchingEggs, 700);
    assert.equal(d14.kpi.dailyEggs.commercialEggs, 100);
    assert.equal(d14.kpi.dailyEggs.crackedEggs, 30);
    assert.equal(d14.kpi.dailyEggs.wasteEggs, 20);

    // HDP % = (850 / ((1005 + 995) / 2)) * 100 = 85.00%
    assert.equal(d14.kpi.hdp.openingLiveHens, 1005);
    assert.equal(d14.kpi.hdp.closingLiveHens, 995);
    assert.equal(d14.kpi.hdp.averageLiveHens, 1000);
    assert.equal(d14.kpi.hdp.hdpPct, 85);

    // Mortality & active-flock feed (260kg, excluding 90kg on closed flock!)
    assert.equal(d14.kpi.dailyMortality.female, 5);
    assert.equal(d14.kpi.dailyMortality.male, 2);
    assert.equal(d14.kpi.dailyMortality.total, 7);
    assert.equal(d14.kpi.feedConsumptionKg, 260);

    // Trends (7-day range) & Breed Standard verification
    assert.equal(d14.charts.eggProductionTrend.length, 7);
    assert.equal(d14.charts.mortalityTrend.length, 7);
    assert.equal(d14.availability.hasAnyEggTrendData, true);
    assert.equal(d14.availability.hasAnyMortalityTrendData, true);
    assert.equal(d14.charts.hdpVsStandard.hasConfiguredStandards, true);

    const f1Cmp = d14.charts.hdpVsStandard.flockComparison.find((f) => f.flockId === activeFlockId);
    const f2Cmp = d14.charts.hdpVsStandard.flockComparison.find((f) => f.flockId === unconfiguredFlockId);
    assert.equal(f1Cmp.ageWeeks, 26);
    assert.equal(f1Cmp.standardHdpPct, 78.5);
    assert.equal(f1Cmp.standardConfigured, true);
    assert.equal(f1Cmp.actualHdpPct, 85);
    assert.equal(f2Cmp.standardConfigured, false);
    assert.equal(f2Cmp.standardHdpPct, null);

    // Egg grading distribution percentages
    const hatchDist = d14.charts.eggGradingDistribution.find((g) => g.key === 'hatchingEggs');
    assert.equal(hatchDist.count, 700);
    assert.equal(hatchDist.percentage, 82.4);

    // Check Selected Date = 2026-12-12 -> Date filter dynamically changes KPI values!
    const res12 = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard?date=2026-12-12&rangeDays=7`)
      .set('Authorization', `Bearer ${supervisorToken}`);

    assert.equal(res12.status, 200);
    const d12 = res12.body.data;
    assert.equal(d12.kpi.dailyEggs.total, 807);
    assert.equal(d12.kpi.dailyMortality.female, 2);
    assert.equal(d12.kpi.dailyMortality.male, 1);
    assert.equal(d12.kpi.dailyMortality.total, 3);
    assert.equal(d12.kpi.feedConsumptionKg, 240);
    // HDP on 2026-12-12 = (807 / ((1010 + 1008)/2)) * 100 = (807 / 1009) * 100 = 79.98%
    assert.equal(d12.kpi.hdp.averageLiveHens, 1009);
    assert.equal(d12.kpi.hdp.hdpPct, 79.98);
  });
});

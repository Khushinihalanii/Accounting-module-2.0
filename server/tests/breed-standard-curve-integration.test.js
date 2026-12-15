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
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breed_curve_integration_test';
const TEST_PASS = 'CurveIntegPass123!';

describe('Breed Standard Curve End-to-End Integration (Flock Age, Matching Curve, Actual vs Expected & Historical Snapshot)', () => {
  let superAdminToken;
  let supervisorToken;
  let companyId;
  let branchId;
  let shedId;
  let cobbBreedId;
  let rossBreedId;
  let cobbWeek4CurveId;
  let flockId;
  let week1LogId;
  let week4LogId;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();

    env.SUPER_ADMIN_EMAIL = 'admin@fids.local';
    env.SUPER_ADMIN_PASSWORD = TEST_PASS;
    await ensureDefaultRoles();
    const sa = await bootstrapSuperAdmin({
      name: 'Super Admin',
      email: 'admin@fids.local',
      password: TEST_PASS,
      setupKey: env.superAdminSetupKey,
    });
    await sa.populate('roles');
    superAdminToken = generateToken(sa);

    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'MPWPCL Curve Integration Co',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Anuppur',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
        enabledModules: ['financial_accounting', 'breeder'],
      });
    assert.equal(compRes.status, 201);
    companyId = compRes.body.data.company._id;

    const br = await Branch.create({
      company: companyId,
      name: 'Anuppur Hatchery',
      code: 'ANP-01',
      isPrimary: true,
      status: 'active',
    });
    branchId = br._id.toString();

    const supRole = await Role.create({
      name: 'Breeder Supervisor',
      key: `supervisor_curve_${companyId}`,
      code: 'SUPERVISOR',
      company: companyId,
      permissions: [
        'companies.read',
        'branches.read',
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_masters.update',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_production.update',
        'breeder_production.approve',
        'breeder_egg_grading.read',
        'breeder_egg_grading.create',
        'breeder_egg_grading.approve',
      ],
      status: 'active',
    });

    const supUser = await User.create({
      name: 'Curve Supervisor',
      email: 'curve.sup@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supRole._id],
      assignedCompanies: [companyId],
      assignedBranches: [br._id],
      defaultBranch: br._id,
      allBranchesAccess: true,
      status: 'active',
    });
    await supUser.populate('roles');
    supervisorToken = generateToken(supUser);

    const shedRes = await request(app)
      .post(`/api/companies/${companyId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shedName: 'Shed A1',
        branch_id: branchId,
        shedType: 'Deep Litter',
        capacityBirds: 5000,
      });
    assert.equal(shedRes.status, 201);
    shedId = shedRes.body.data._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Configure Breed Master + Week-wise Standard Curves for two distinct breeds', async () => {
    const [bCobb, bRoss] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyId}/breeder/breeds`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ breedName: 'Cobb 430Y' }),
      request(app)
        .post(`/api/companies/${companyId}/breeder/breeds`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({ breedName: 'Ross 308' }),
    ]);
    assert.equal(bCobb.status, 201);
    assert.equal(bRoss.status, 201);
    cobbBreedId = bCobb.body.data.breed_master_id;
    rossBreedId = bRoss.body.data.breed_master_id;
    assert.ok(cobbBreedId && rossBreedId);

    // Cobb Week 1 & Week 4 curves (Week 2 intentionally omitted to test missing-week handling)
    const [c1, c4, r4] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyId}/breeder/breed-standard-curves`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          breed_master_id: cobbBreedId,
          age_week: 1,
          std_hdp_pct: 0,
          std_hatchable_egg_pct: 0,
          std_cum_mortality_pct: 0.5,
        }),
      request(app)
        .post(`/api/companies/${companyId}/breeder/breed-standard-curves`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          breed_master_id: cobbBreedId,
          age_week: 4,
          std_hdp_pct: 75,
          std_hatchable_egg_pct: 80,
          std_cum_mortality_pct: 2,
        }),
      // Different curve for Ross Week 4 to verify no cross-breed confusion
      request(app)
        .post(`/api/companies/${companyId}/breeder/breed-standard-curves`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          breed_master_id: rossBreedId,
          age_week: 4,
          std_hdp_pct: 40,
          std_hatchable_egg_pct: 50,
          std_cum_mortality_pct: 5,
        }),
    ]);

    assert.equal(c1.status, 201);
    assert.equal(c4.status, 201);
    assert.equal(r4.status, 201);
    cobbWeek4CurveId = c4.body.data._id;
  });

  test('2. Create Flock linked to breed_master_id & housing_date 2026-12-01 and verify auto age + Week 1/Week 4/missing-Week 2 curve matching', async () => {
    const flockRes = await request(app)
      .post(`/api/companies/${companyId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Cobb Test Batch',
        shed_id: shedId,
        breed_master_id: cobbBreedId,
        housing_date: '2026-12-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        bird_stage: 'Layering',
      });
    assert.equal(flockRes.status, 201);
    assert.equal(flockRes.body.data.breed_master_id, cobbBreedId);
    flockId = flockRes.body.data._id;

    // Preview opening-counts on 2026-12-22 (21 days after 2026-12-01 = 3 Weeks 0 Days, Curve Week 4)
    const previewWeek4 = await request(app)
      .get(`/api/companies/${companyId}/breeder/daily-logs/opening-counts?shedId=${shedId}&flockId=${flockId}&logDate=2026-12-22`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId);
    assert.equal(previewWeek4.status, 200);
    assert.equal(previewWeek4.body.data.flockAge.totalDays, 21);
    assert.equal(previewWeek4.body.data.flockAge.weeks, 3);
    assert.equal(previewWeek4.body.data.flockAge.days, 0);
    assert.equal(previewWeek4.body.data.flockAge.curveAgeWeek, 4);
    assert.equal(previewWeek4.body.data.breedStandard.configured, true);
    assert.equal(previewWeek4.body.data.breedStandard.stdHdpPct, 75);
    assert.equal(previewWeek4.body.data.breedStandard.stdHatchableEggPct, 80);

    // Preview on unconfigured Week 2 (2026-12-10 -> day 9 -> 1w 2d -> Curve Week 2)
    const previewWeek2 = await request(app)
      .get(`/api/companies/${companyId}/breeder/daily-logs/opening-counts?shedId=${shedId}&flockId=${flockId}&logDate=2026-12-10`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId);
    assert.equal(previewWeek2.status, 200);
    assert.equal(previewWeek2.body.data.flockAge.weeks, 1);
    assert.equal(previewWeek2.body.data.flockAge.days, 2);
    assert.equal(previewWeek2.body.data.flockAge.curveAgeWeek, 2);
    assert.equal(previewWeek2.body.data.breedStandard.configured, false);
    assert.equal(previewWeek2.body.data.breedStandard.message, 'Standard data not configured for this flock age');

    // Create & approve Week 1 log (2026-12-01 -> 5 female deaths, 0 male deaths)
    const logW1Res = await request(app)
      .post(`/api/companies/${companyId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId)
      .send({
        logDate: '2026-12-01',
        shed: shedId,
        flock: flockId,
        openingFemale: 1000,
        openingMale: 100,
        mortalityFemale: 5,
        mortalityMale: 0,
      });
    assert.equal(logW1Res.status, 201);
    week1LogId = logW1Res.body.data._id;
    assert.equal(logW1Res.body.data.flockAge.weeks, 0);
    assert.equal(logW1Res.body.data.flockAge.days, 0);
    assert.equal(logW1Res.body.data.standardComparison.configured, true);
    assert.equal(logW1Res.body.data.standardComparison.mortality.actualCumPct, 0.45);
    await request(app)
      .patch(`/api/companies/${companyId}/breeder/daily-logs/${week1LogId}/approve`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId);

    // Create Week 2 log (unconfigured standard week)
    const logW2Res = await request(app)
      .post(`/api/companies/${companyId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId)
      .send({
        logDate: '2026-12-10',
        shed: shedId,
        flock: flockId,
        mortalityFemale: 0,
        mortalityMale: 0,
      });
    assert.equal(logW2Res.status, 201);
    assert.equal(logW2Res.body.data.standardComparison.configured, false);
    assert.equal(
      logW2Res.body.data.standardComparison.message,
      'Standard data not configured for this flock age'
    );
  });

  test('3. Actual vs Expected comparison reconciles with Egg Grading & cumulative mortality and freezes historical snapshot on approve', async () => {
    // Create Week 4 log on 2026-12-22: openingFemale=995, mortalityFemale=10 -> closingFemale=985 -> avgLiveHens=990
    // Cumulative mortality = 5 (W1) + 10 (W4) = 15 out of 1100 opening birds = 1.36% (<= 2.00% std -> Above/Within)
    const logW4Res = await request(app)
      .post(`/api/companies/${companyId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId)
      .send({
        logDate: '2026-12-22',
        shed: shedId,
        flock: flockId,
        mortalityFemale: 10,
        mortalityMale: 0,
      });
    assert.equal(logW4Res.status, 201);
    week4LogId = logW4Res.body.data._id;

    // Record Egg Grading for Week 4 log: 800 total eggs (680 hatching = 85%) on 990 avg hens => HDP = 80.81% (> 75% std!)
    const gradRes = await request(app)
      .post(`/api/companies/${companyId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId)
      .send({
        dailyLog: week4LogId,
        hatchingEggs: 680,
        commercialTableEggs: 100,
        crackedEggs: 15,
        wasteEggs: 5,
      });
    assert.equal(gradRes.status, 201);
    await request(app)
      .patch(`/api/companies/${companyId}/breeder/egg-gradings/${gradRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId);

    // Approve Week 4 log (freezes standardSnapshot at 75% HDP / 80% Hatchable / 2% Mortality)
    const appW4 = await request(app)
      .patch(`/api/companies/${companyId}/breeder/daily-logs/${week4LogId}/approve`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId);
    assert.equal(appW4.status, 200);

    const cmp = appW4.body.data.standardComparison;
    assert.equal(cmp.configured, true);
    assert.equal(cmp.curveAgeWeek, 4);
    assert.equal(cmp.eggProduction.expectedPct, 75);
    assert.equal(cmp.eggProduction.expectedEggs, 743); // round(990 * 0.75)
    assert.equal(cmp.eggProduction.actualEggs, 800);
    assert.equal(cmp.eggProduction.actualPct, 80.81);
    assert.equal(cmp.eggProduction.indicator, 'Above Standard');

    assert.equal(cmp.hatchableEggs.expectedPct, 80);
    assert.equal(cmp.hatchableEggs.actualEggs, 680);
    assert.equal(cmp.hatchableEggs.actualPct, 85);
    assert.equal(cmp.hatchableEggs.indicator, 'Above Standard');

    assert.equal(cmp.mortality.expectedCumPct, 2);
    assert.equal(cmp.mortality.actualCumBirds, 15);
    assert.equal(cmp.mortality.actualCumPct, 1.36);
    assert.equal(cmp.mortality.indicator, 'Above Standard');
    assert.equal(cmp.overallIndicator, 'Above Standard');

    // Edit Cobb Week 4 standard curve later -> historical approved log MUST retain original snapshot (75%, not 95%)
    const curveEditRes = await request(app)
      .put(`/api/companies/${companyId}/breeder/breed-standard-curves/${cobbWeek4CurveId}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: cobbBreedId,
        age_week: 4,
        std_hdp_pct: 95,
        std_hatchable_egg_pct: 92,
        std_cum_mortality_pct: 0.5,
      });
    assert.equal(curveEditRes.status, 200);

    const reloadedLog = await request(app)
      .get(`/api/companies/${companyId}/breeder/daily-logs/${week4LogId}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchId);
    assert.equal(reloadedLog.status, 200);
    assert.equal(reloadedLog.body.data.standardComparison.eggProduction.expectedPct, 75);
    assert.equal(reloadedLog.body.data.standardComparison.hatchableEggs.expectedPct, 80);
    assert.equal(reloadedLog.body.data.standardComparison.mortality.expectedCumPct, 2);
  });
});

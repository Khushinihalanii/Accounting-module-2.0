import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import BreederFlock from '../src/models/BreederFlock.js';
import BreederDailyLog from '../src/models/BreederDailyLog.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_daily_performance_test';
const TEST_PASS = 'DailyPerfPass123!';

describe('Breeder Operations – Daily Shed Performance Entry API, Validations, RBAC & Workflow', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let branchAId;
  let branchBId;

  let fullSupToken;
  let readOnlySupToken;
  let creatorNoApproveToken;
  let accountantToken;

  let breedId;
  let activeShedId;
  let secondShedId;
  let inactiveShedId;
  let crossCoShedId;
  let activeFlockId;
  let closedFlockId;

  let draftLogId;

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
        name: 'MPWPCL Daily Perf Co A',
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
        name: 'External Breeder Co B',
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
      name: 'Bhopal Farm Branch',
      code: 'BR-BPL-01',
      status: 'active',
    });
    branchAId = branchA._id.toString();

    const branchB = await Branch.create({
      company: companyBId,
      name: 'Anand Farm Branch',
      code: 'BR-AND-01',
      status: 'active',
    });
    branchBId = branchB._id.toString();

    const fullSupRole = await Role.create({
      name: 'Full Breeder Supervisor',
      key: `sup_full_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_sheds.update',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.update',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_production.update',
        'breeder_production.approve',
        'breeder_reports.read',
      ],
      status: 'active',
    });

    const readSupRole = await Role.create({
      name: 'Read Only Breeder Supervisor',
      key: `sup_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_production.read', 'breeder_sheds.read', 'breeder_flocks.read'],
      status: 'active',
    });

    const creatorSupRole = await Role.create({
      name: 'Entry Only Breeder Supervisor',
      key: `sup_entry_${companyAId}`,
      code: 'SUP_ENTRY',
      company: companyAId,
      permissions: ['breeder_production.read', 'breeder_production.create', 'breeder_production.update'],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Role',
      key: `acc_daily_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const fullSupUser = await User.create({
      name: 'Full Supervisor',
      email: 'full.sup@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [fullSupRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA._id],
      allBranchesAccess: true,
      status: 'active',
    });
    await fullSupUser.populate('roles');
    fullSupToken = generateToken(fullSupUser);

    const readSupUser = await User.create({
      name: 'Read Supervisor',
      email: 'read.sup@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [readSupRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await readSupUser.populate('roles');
    readOnlySupToken = generateToken(readSupUser);

    const creatorSupUser = await User.create({
      name: 'Creator Supervisor',
      email: 'creator.sup@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [creatorSupRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await creatorSupUser.populate('roles');
    creatorNoApproveToken = generateToken(creatorSupUser);

    const accUser = await User.create({
      name: 'Accountant User',
      email: 'acc.daily@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await accUser.populate('roles');
    accountantToken = generateToken(accUser);

    const supBUser = await User.create({
      name: 'Company B Supervisor',
      email: 'sup.b@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [fullSupRole._id],
      assignedCompanies: [companyBId],
      assignedBranches: [branchB._id],
      allBranchesAccess: true,
      status: 'active',
    });
    await supBUser.populate('roles');
    const supBToken = generateToken(supBUser);

    // Seed Breed, Sheds, and Flocks using existing Master APIs
    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ breedName: 'Ross 308' });
    assert.equal(breedRes.status, 201);
    breedId = breedRes.body.data._id;

    const shed1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ shedName: 'Layer Shed 01', branch_id: branchAId, shedType: 'Deep Litter', capacityBirds: 5000, status: 'active' });
    assert.equal(shed1Res.status, 201);
    activeShedId = shed1Res.body.data._id;

    const shed2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ shedName: 'Layer Shed 02', branch_id: branchAId, shedType: 'Cage', capacityBirds: 3000, status: 'active' });
    assert.equal(shed2Res.status, 201);
    secondShedId = shed2Res.body.data._id;

    const inactiveShedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ shedName: 'Retired Shed', branch_id: branchAId, shedType: 'Deep Litter', capacityBirds: 1000, status: 'inactive' });
    assert.equal(inactiveShedRes.status, 201);
    inactiveShedId = inactiveShedRes.body.data._id;

    const crossShedRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supBToken}`)
      .send({ shedName: 'External Shed', branch_id: branchBId, shedType: 'Deep Litter', capacityBirds: 2000, status: 'active' });
    assert.equal(crossShedRes.status, 201);
    crossCoShedId = crossShedRes.body.data._id;

    const flock1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Batch A-2026',
        breed: breedId,
        placementDate: '2026-06-01',
        openingMaleCount: 100,
        openingFemaleCount: 1000,
        liveMaleCount: 100,
        liveFemaleCount: 1000,
        currentSheds: [{ shed: activeShedId, maleCount: 100, femaleCount: 1000 }],
      });
    assert.equal(flock1Res.status, 201);
    activeFlockId = flock1Res.body.data._id;

    const closedFlockRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Closed Old Batch',
        breed: breedId,
        shed: secondShedId,
        placementDate: '2025-01-01',
        openingMaleCount: 50,
        openingFemaleCount: 500,
        liveMaleCount: 40,
        liveFemaleCount: 400,
        currentSheds: [{ shed: secondShedId, maleCount: 40, femaleCount: 400 }],
        status: 'closed',
        lifecycleStage: 'Closed',
      });
    assert.equal(closedFlockRes.status, 201);
    closedFlockId = closedFlockRes.body.data._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. RBAC & Authentication: enforces Supervisor role, granular breeder_production permissions, and company isolation', async () => {
    const unauth = await request(app).get(`/api/companies/${companyAId}/breeder/daily-logs`);
    assert.equal(unauth.status, 401);

    const sa = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(sa.status, 200);

    const acc = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(acc.status, 403);

    const crossCo = await request(app)
      .get(`/api/companies/${companyBId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(crossCo.status, 403);

    // Read-only supervisor can list, but cannot create
    const readList = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(readList.status, 200);

    const readCreate = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${readOnlySupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: activeShedId,
        flock: activeFlockId,
        mortalityFemale: 1,
      });
    assert.equal(readCreate.status, 403);
  });

  test('2. Validations: rejects negative numbers, excess mortality+culling, invalid dates, bad temp, inactive/closed masters', async () => {
    // Invalid calendar date
    const badDate = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-02-31', shed: activeShedId, flock: activeFlockId });
    assert.equal(badDate.status, 400);

    // Inactive shed
    const inactiveShed = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: inactiveShedId, flock: activeFlockId });
    assert.equal(inactiveShed.status, 400);

    // Cross-company shed
    const crossShed = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: crossCoShedId, flock: activeFlockId });
    assert.equal(crossShed.status, 400);

    // Closed flock
    const closedFlock = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: activeShedId, flock: closedFlockId });
    assert.equal(closedFlock.status, 400);

    // Negative mortality
    const negMort = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: activeShedId, flock: activeFlockId, mortalityFemale: -1 });
    assert.equal(negMort.status, 400);

    // Negative culling
    const negCull = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: activeShedId, flock: activeFlockId, cullingMale: -2 });
    assert.equal(negCull.status, 400);

    // Mortality + Culling > opening female (1000)
    const excessFemale = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: activeShedId,
        flock: activeFlockId,
        openingFemale: 1000,
        mortalityFemale: 600,
        cullingFemale: 401,
      });
    assert.equal(excessFemale.status, 400);

    // Mortality + Culling > opening male (100)
    const excessMale = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: activeShedId,
        flock: activeFlockId,
        openingMale: 100,
        mortalityMale: 70,
        cullingMale: 31,
      });
    assert.equal(excessMale.status, 400);

    // Negative water intake
    const negWater = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: activeShedId, flock: activeFlockId, waterIntake: -10 });
    assert.equal(negWater.status, 400);

    // minTemp > maxTemp
    const badTemp = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ logDate: '2026-12-10', shed: activeShedId, flock: activeFlockId, minTemp: 34, maxTemp: 28 });
    assert.equal(badTemp.status, 400);
  });

  test('3. Opening counts lookup, Draft creation, Closing calculation & Duplicate prevention', async () => {
    const openRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs/opening-counts?shedId=${activeShedId}&flockId=${activeFlockId}&logDate=2026-12-10`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(openRes.status, 200);
    assert.equal(openRes.body.data.openingFemale, 1000);
    assert.equal(openRes.body.data.openingMale, 100);
    assert.equal(openRes.body.data.source, 'flock_shed_allocation');

    // Create draft (even if client passes status: 'approved', backend must force 'draft')
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        logDate: '2026-12-10',
        shed: activeShedId,
        flock: activeFlockId,
        mortalityFemale: 4,
        cullingFemale: 1,
        mortalityMale: 1,
        cullingMale: 1,
        waterIntake: 350,
        waterUnit: 'Liters',
        minTemp: 21.5,
        maxTemp: 29.0,
        tempUnit: 'C',
        remarks: 'Morning inspection normal',
        status: 'approved',
      });
    assert.equal(createRes.status, 201);
    const created = createRes.body.data;
    draftLogId = created._id;

    assert.equal(created.status, 'draft');
    assert.equal(created.openingFemale, 1000);
    assert.equal(created.openingMale, 100);
    assert.equal(created.closingFemale, 995);
    assert.equal(created.closingMale, 98);
    assert.equal(created.logDateKey, '2026-12-10');

    // Duplicate entry for same (company, shed, flock, logDate) -> 409
    const dupRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: activeShedId,
        flock: activeFlockId,
        mortalityFemale: 0,
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_DAILY_LOG');

    // Shed-dependent Flock dropdown API returns only active flocks assigned to the requested Shed
    const [shed1FlocksRes, shed2FlocksRes] = await Promise.all([
      request(app)
        .get(`/api/companies/${companyAId}/breeder/daily-logs/flock-options?shedId=${activeShedId}`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`),
      request(app)
        .get(`/api/companies/${companyAId}/breeder/daily-logs/flock-options?shedId=${secondShedId}`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`),
    ]);
    assert.equal(shed1FlocksRes.status, 200);
    assert.equal(shed1FlocksRes.body.data.flocks.length, 1);
    assert.equal(String(shed1FlocksRes.body.data.flocks[0]._id), String(activeFlockId));
    assert.equal(shed2FlocksRes.status, 200);
    assert.equal(shed2FlocksRes.body.data.flocks.length, 0);

    // Selecting an unlinked shed + flock pair MUST be rejected by backend (400 INVALID_SHED_FLOCK_RELATION)
    const mismatchedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-10',
        shed: secondShedId,
        flock: activeFlockId,
        openingFemale: 0,
        openingMale: 0,
      });
    assert.equal(mismatchedRes.status, 400);
    assert.equal(mismatchedRes.body.error.code, 'INVALID_SHED_FLOCK_RELATION');

    // Create a linked flock on secondShedId and verify shed-dependent dropdown & daily log work together
    const shed2FlockRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Batch B-2026',
        breed: breedId,
        placementDate: '2026-07-01',
        openingMaleCount: 40,
        openingFemaleCount: 400,
        shed: secondShedId,
      });
    assert.equal(shed2FlockRes.status, 201);
    const secondFlockId = shed2FlockRes.body.data._id;

    const shed2FlocksAfter = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs/flock-options?shedId=${secondShedId}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(shed2FlocksAfter.status, 200);
    assert.equal(shed2FlocksAfter.body.data.flocks.length, 1);
    assert.equal(String(shed2FlocksAfter.body.data.flocks[0]._id), String(secondFlockId));

    const validShed2Log = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        logDate: '2026-12-10',
        shed: secondShedId,
        flock: secondFlockId,
        mortalityFemale: 1,
      });
    assert.equal(validShed2Log.status, 201);

    // Delete that extra draft cleanly
    const delDraftRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/daily-logs/${validShed2Log.body.data._id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(delDraftRes.status, 200);
  });

  test('4. Draft Edit, Permission-gated Approval, Flock Live Sync, Immutability & Dashboard Integration', async () => {
    // Update draft while still draft -> recalculates closing counts
    const updateRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        mortalityFemale: 3,
        cullingFemale: 2,
        mortalityMale: 1,
        cullingMale: 0,
        remarks: 'Updated draft count',
      });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.closingFemale, 995);
    assert.equal(updateRes.body.data.closingMale, 99);

    // Submit draft -> pending_approval
    const submitRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.status, 'pending_approval');
    assert.ok(submitRes.body.data.submittedBy);
    assert.ok(submitRes.body.data.submittedAt);

    // List with branch scope header returns stats with pendingApproval: 1
    const listScoped = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .set('X-Branch-Id', branchAId);
    assert.equal(listScoped.status, 200);
    assert.equal(listScoped.body.data.stats.pendingApproval, 1);

    // Invalid/cross-company branch header is rejected (400)
    const badBranch = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .set('X-Branch-Id', branchBId);
    assert.equal(badBranch.status, 400);

    // User without breeder_production.approve cannot approve (403)
    const forbiddenApprove = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}/approve`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(forbiddenApprove.status, 403);

    // Dashboard should NOT count draft or pending_approval logs yet
    const dashBefore = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard?date=2026-12-10`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(dashBefore.status, 200);
    assert.equal(dashBefore.body.data.kpi.dailyMortality.total, 0);

    // Supervisor WITH breeder_production.approve approves the entry
    const approveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.ok(approveRes.body.data.approvedBy);
    assert.ok(approveRes.body.data.approvedAt);

    // Flock live counts & shed allocation are decremented cleanly (1000 - 5 = 995, 100 - 1 = 99)
    const flockDoc = await BreederFlock.findById(activeFlockId).lean();
    assert.equal(flockDoc.liveFemaleCount, 995);
    assert.equal(flockDoc.liveMaleCount, 99);
    const alloc = flockDoc.currentSheds.find((s) => String(s.shed) === activeShedId);
    assert.equal(alloc.femaleCount, 995);
    assert.equal(alloc.maleCount, 99);

    // Dashboard now reflects approved daily mortality!
    const dashAfter = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard?date=2026-12-10`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(dashAfter.status, 200);
    assert.equal(dashAfter.body.data.kpi.dailyMortality.female, 3);
    assert.equal(dashAfter.body.data.kpi.dailyMortality.male, 1);
    assert.equal(dashAfter.body.data.kpi.dailyMortality.total, 4);

    // Next day's opening counts resolve from previous approved log's closing counts
    const nextDayOpen = await request(app)
      .get(`/api/companies/${companyAId}/breeder/daily-logs/opening-counts?shedId=${activeShedId}&flockId=${activeFlockId}&logDate=2026-12-11`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(nextDayOpen.status, 200);
    assert.equal(nextDayOpen.body.data.openingFemale, 995);
    assert.equal(nextDayOpen.body.data.openingMale, 99);
    assert.equal(nextDayOpen.body.data.source, 'previous_approved_log');

    // Approved records cannot be re-approved, edited, or deleted
    const reApprove = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(reApprove.status, 409);

    const editApproved = await request(app)
      .put(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ mortalityFemale: 1 });
    assert.equal(editApproved.status, 409);
    assert.equal(editApproved.body.error.code, 'IMMUTABLE_APPROVED_RECORD');

    const delApproved = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/daily-logs/${draftLogId}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delApproved.status, 409);
    assert.equal(delApproved.body.error.code, 'IMMUTABLE_APPROVED_RECORD');
  });
});

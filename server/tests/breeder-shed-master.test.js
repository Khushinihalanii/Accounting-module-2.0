import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import BreederShed from '../src/models/BreederShed.js';
import BreederFlock from '../src/models/BreederFlock.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';
import { createCompanyAdminToken } from './helpers/companyAdminToken.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_shed_master_test';
const TEST_PASS = 'ShedPass123!';

describe('MPWPCL Breeder-Shed Master – Schema, PK/FK, Validations & Safe Deactivation', () => {
  let superAdminToken;
  let companyAdminToken;
  let companyAId;
  let companyBId;
  let branchA1Id;
  let branchA2Id;
  let branchBId;
  let supervisorToken;
  let accountantToken;

  let shed1Id;
  let shed2Id;
  let breedId;
  let flockId;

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
        name: 'Jamani Poultry Unit A',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Jamani',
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
        name: 'Other Poultry Co B',
        country: 'India',
        state: 'Maharashtra',
        city: 'Nagpur',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    const branchA1 = await Branch.create({ company: companyAId, name: 'Jamani Unit 1', code: 'BR-JAM-1', status: 'active' });
    const branchA2 = await Branch.create({ company: companyAId, name: 'Jamani Unit 2', code: 'BR-JAM-2', status: 'active' });
    const branchB = await Branch.create({ company: companyBId, name: 'Co B Branch', code: 'BR-EXT-1', status: 'active' });
    branchA1Id = branchA1._id.toString();
    branchA2Id = branchA2._id.toString();
    branchBId = branchB._id.toString();

    const supRole = await Role.create({
      name: 'Supervisor',
      key: `sup_shed_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_sheds.update',
        'breeder_sheds.delete',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.approve',
      ],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant',
      key: `acc_shed_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const supUser = await User.create({
      name: 'Jamani Supervisor',
      email: 'sup.shed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1._id, branchA2._id],
      allBranchesAccess: true,
      status: 'active',
    });
    await supUser.populate('roles');
    supervisorToken = generateToken(supUser);

    const accUser = await User.create({
      name: 'Accounting Staff',
      email: 'acc.shed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await accUser.populate('roles');
    accountantToken = generateToken(accUser);
    companyAdminToken = await createCompanyAdminToken([{ _id: companyAId }]);

    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breedName: 'Cobb 430Y' });
    assert.equal(breedRes.status, 201);
    breedId = breedRes.body.data._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Authorization: Super Admin and Accountant-only users are blocked (403) from Breeder-Shed Master', async () => {
    const unauth = await request(app).get(`/api/companies/${companyAId}/breeder/sheds`);
    assert.equal(unauth.status, 401);

    const sa = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(sa.status, 403);

    const acc = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ shed_name: 'Illegal Shed', branch_id: branchA1Id, shed_type: 'Deep Litter', max_bird_capacity: 1000, status: 'Active' });
    assert.equal(acc.status, 403);
  });

  test('2. Add Shed enforces validation (Branch FK, Deep Litter/Cage, positive capacity, Active/Inactive/Vacant, unique shed_code)', async () => {
    // Missing branch_id without unit default -> 400
    const noBranch = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_name: 'No Branch Shed', shed_type: 'Deep Litter', max_bird_capacity: 2000, status: 'Active' });
    assert.equal(noBranch.status, 400);

    // Cross-company branch_id -> 400
    const crossBranch = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_name: 'Cross Co Shed', branch_id: branchBId, shed_type: 'Deep Litter', max_bird_capacity: 2000, status: 'Active' });
    assert.equal(crossBranch.status, 400);

    // Invalid shed_type -> 400
    const badType = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_name: 'Bad Type', branch_id: branchA1Id, shed_type: 'Open Floor', max_bird_capacity: 2000, status: 'Active' });
    assert.equal(badType.status, 400);

    // Zero or negative max_bird_capacity -> 400
    const zeroCap = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_name: 'Zero Cap', branch_id: branchA1Id, shed_type: 'Cage', max_bird_capacity: 0, status: 'Active' });
    assert.equal(zeroCap.status, 400);

    // Invalid status ('maintenance') -> 400
    const badStatus = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_name: 'Bad Status', branch_id: branchA1Id, shed_type: 'Cage', max_bird_capacity: 1500, status: 'maintenance' });
    assert.equal(badStatus.status, 400);

    // Valid Deep Litter Active shed -> 201 (SHD-001)
    const create1 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_name: 'Jamani Deep Litter House 1',
        branch_id: branchA1Id,
        shed_type: 'Deep Litter',
        max_bird_capacity: 4000,
        status: 'Active',
      });
    assert.equal(create1.status, 201);
    const s1 = create1.body.data;
    shed1Id = s1.shed_id;
    assert.equal(s1.shed_id, s1._id);
    assert.equal(s1.shed_code, 'SHD-001');
    assert.equal(s1.branch_id, branchA1Id);
    assert.equal(s1.shed_type, 'Deep Litter');
    assert.equal(s1.max_bird_capacity, 4000);
    assert.equal(s1.status, 'active');

    // Duplicate manual shed_code -> 409
    const dupCode = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_code: 'SHD-001',
        shed_name: 'Duplicate Code Shed',
        branch_id: branchA1Id,
        shed_type: 'Cage',
        max_bird_capacity: 2500,
        status: 'Vacant',
      });
    assert.equal(dupCode.status, 409);

    // Valid Cage Vacant shed -> 201 (SHD-002)
    const create2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_name: 'Jamani Cage Unit 2',
        branch_id: branchA2Id,
        shed_type: 'Cage',
        max_bird_capacity: 6000,
        status: 'Vacant',
      });
    assert.equal(create2.status, 201);
    shed2Id = create2.body.data.shed_id;
    assert.equal(create2.body.data.shed_code, 'SHD-002');
    assert.equal(create2.body.data.status, 'vacant');
  });

  test('3. List Shed (search, filter by branch/type/status, pagination) & View Shed & Edit Shed', async () => {
    const pagedRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds?paginated=true&page=1&limit=1`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(pagedRes.status, 200);
    assert.equal(pagedRes.body.data.sheds.length, 1);
    assert.equal(pagedRes.body.data.pagination.total, 2);
    assert.equal(pagedRes.body.data.pagination.pages, 2);

    const filterRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds?paginated=true&shed_type=Cage&status=Vacant&branch_id=${branchA2Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(filterRes.status, 200);
    assert.equal(filterRes.body.data.sheds.length, 1);
    assert.equal(filterRes.body.data.sheds[0].shed_id, shed2Id);

    // Search by primary key shed_id
    const searchById = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds?paginated=true&search=${shed1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(searchById.status, 200);
    assert.equal(searchById.body.data.sheds.length, 1);
    assert.equal(searchById.body.data.sheds[0].shed_code, 'SHD-001');

    // View Shed by shed_id
    const viewRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.body.data.shed_id, shed1Id);
    assert.equal(viewRes.body.data.branch.code, 'BR-JAM-1');

    // Edit Shed rejects immutable shed_code / shed_id change, allows updating name/type/capacity/branch/status
    const immCode = await request(app)
      .put(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_code: 'SHD-999' });
    assert.equal(immCode.status, 400);

    const editRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/sheds/${shed2Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_name: 'Jamani Cage Unit 2 Updated',
        max_bird_capacity: 6500,
        status: 'Active',
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.shed_name, 'Jamani Cage Unit 2 Updated');
    assert.equal(editRes.body.data.max_bird_capacity, 6500);
    assert.equal(editRes.body.data.status, 'active');
  });

  test('4. Safe Deactivate Shed blocks active flock assignment and preserves historical references', async () => {
    // Assign active flock to shed1Id
    const flockRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Jamani Active Batch',
        breed: breedId,
        placementDate: '2026-10-01',
        openingMaleCount: 200,
        openingFemaleCount: 2000,
        currentSheds: [{ shed: shed1Id, maleCount: 200, femaleCount: 2000 }],
      });
    assert.equal(flockRes.status, 201);
    flockId = flockRes.body.data._id;

    // Deactivating shed1Id while active flock is assigned MUST fail (both /deactivate & PUT status=Inactive & DELETE)
    const blockDeact = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}/deactivate`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(blockDeact.status, 409);
    assert.equal(blockDeact.body.error.code, 'SHED_ACTIVE_FLOCK_ASSIGNED');

    const blockPutInactive = await request(app)
      .put(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ status: 'Inactive' });
    assert.equal(blockPutInactive.status, 409);
    assert.equal(blockPutInactive.body.error.code, 'SHED_ACTIVE_FLOCK_ASSIGNED');

    const blockDelActive = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(blockDelActive.status, 409);

    // Close flock -> flock is now closed (historical reference exists!)
    const closeFlockRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${flockId}/close`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ closureDate: '2026-12-10' });
    assert.equal(closeFlockRes.status, 200);

    // Hard delete STILL blocked because historical flock record references shed1Id
    const blockDelHistory = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(blockDelHistory.status, 409);
    assert.equal(blockDelHistory.body.error.code, 'SHED_IN_USE');

    // Safe Deactivate SUCCEEDS now that no active flock is assigned, while preserving shed & historical flock ref
    const safeDeact = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/sheds/${shed1Id}/deactivate`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(safeDeact.status, 200);
    assert.equal(safeDeact.body.data.status, 'inactive');

    // Historical flock and shed record remain intact in DB
    const shedStillExists = await BreederShed.findById(shed1Id).lean();
    assert.ok(shedStillExists);
    assert.equal(shedStillExists.status, 'inactive');
    const flockStillExists = await BreederFlock.findById(flockId).lean();
    assert.equal(flockStillExists.currentSheds[0].shed.toString(), shed1Id);
  });

  test('5. Delete Shed enforces RBAC/branch scope, deletes unlinked sheds, and blocks sheds linked to transactional records', async () => {
    const db = mongoose.connection.db;

    // Create two fresh sheds under branchA1Id
    const sUnusedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        branch_id: branchA1Id,
        shed_name: 'Disposable Shed A1',
        shed_type: 'Deep Litter',
        max_bird_capacity: 1500,
        status: 'Vacant',
      });
    assert.equal(sUnusedRes.status, 201);
    const unusedShedId = sUnusedRes.body.data._id;

    // Read-only user without breeder_sheds.delete -> 403
    const supReadRole = await Role.create({
      name: 'Supervisor Reader',
      key: `sup_shed_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_sheds.read'],
      status: 'active',
    });
    const readOnlyUser = await User.create({
      name: 'Read Only Sup',
      email: 'readonly.shed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supReadRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      status: 'active',
    });
    await readOnlyUser.populate('roles');
    const readOnlyToken = generateToken(readOnlyUser);

    const noPermDel = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${unusedShedId}`)
      .set('Authorization', `Bearer ${readOnlyToken}`);
    assert.equal(noPermDel.status, 403);

    // Mismatched branch context (X-Branch-Id: branchA2Id while shed is on branchA1Id) -> 403
    const wrongBranchDel = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${unusedShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchA2Id);
    assert.equal(wrongBranchDel.status, 403);

    // Accountant -> 403
    const accDel = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${unusedShedId}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accDel.status, 403);

    // Valid delete in matching branch context -> 200 and deleted from DB
    const delOk = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${unusedShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Branch-Id', branchA1Id);
    assert.equal(delOk.status, 200);
    assert.equal(delOk.body.message, 'Shed deleted successfully.');
    assert.equal(await BreederShed.findById(unusedShedId), null);

    // Test transactional collection blocking across Daily Log, Feed Detail, Egg Grading, Vaccination, and Dispatch
    const expectedLinkedMsg = 'This Shed cannot be deleted because it is already linked to existing records.';
    const blockingCollections = [
      'breeder_daily_logs',
      'breeder_shed_feed_details',
      'breeder_egg_gradings',
      'breeder_vaccination_logs',
      'breeder_egg_dispatches',
    ];

    for (const colName of blockingCollections) {
      const linkedShedRes = await request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          branch_id: branchA1Id,
          shed_name: `Linked Shed ${colName}`,
          shed_type: 'Cage',
          max_bird_capacity: 2000,
          status: 'Active',
        });
      assert.equal(linkedShedRes.status, 201);
      const linkedId = linkedShedRes.body.data._id;

      await db.collection(colName).insertOne({
        company: new mongoose.Types.ObjectId(companyAId),
        branch: new mongoose.Types.ObjectId(branchA1Id),
        shed: new mongoose.Types.ObjectId(linkedId),
        createdAt: new Date(),
      });

      const blockedRes = await request(app)
        .delete(`/api/companies/${companyAId}/breeder/sheds/${linkedId}`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .set('X-Branch-Id', branchA1Id);
      assert.equal(blockedRes.status, 409);
      assert.equal(blockedRes.body.error.code, 'SHED_IN_USE');
      assert.equal(blockedRes.body.error.message, expectedLinkedMsg);
      assert.ok(await BreederShed.findById(linkedId).lean());
    }
  });

  test('6. Dynamic Shed Available Capacity tracks flock allocations, daily movements, edit guard & closure without double counting', async () => {
    const capShedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        branch_id: branchA1Id,
        shed_name: 'Dynamic Capacity Shed',
        shed_type: 'Deep Litter',
        max_bird_capacity: 5000,
        status: 'Active',
      });
    assert.equal(capShedRes.status, 201);
    const capShedId = capShedRes.body.data._id;
    assert.equal(capShedRes.body.data.occupied_birds, 0);
    assert.equal(capShedRes.body.data.available_capacity, 5000);

    // Allocate Flock 1 with 500 birds (450F + 50M)
    const f1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Cap Batch 1',
        breed: breedId,
        shed: capShedId,
        housing_date: '2026-12-01',
        opening_female_count: 450,
        opening_male_count: 50,
      });
    assert.equal(f1Res.status, 201);
    const f1Id = f1Res.body.data._id;

    let shedCheck = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds/${capShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(shedCheck.status, 200);
    assert.equal(shedCheck.body.data.max_bird_capacity, 5000);
    assert.equal(shedCheck.body.data.occupied_birds, 500);
    assert.equal(shedCheck.body.data.available_capacity, 4500);

    // Exceeding available capacity (4501 > 4500) must fail
    const overCapRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Over Capacity Batch',
        breed: breedId,
        shed: capShedId,
        housing_date: '2026-12-02',
        opening_female_count: 4501,
        opening_male_count: 0,
      });
    assert.equal(overCapRes.status, 400);
    assert.equal(overCapRes.body.error.code, 'SHED_CAPACITY_EXCEEDED');

    // Allocate Flock 2 with 1000 birds (900F + 100M) -> occupied = 1500, available = 3500
    const f2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flockName: 'Cap Batch 2',
        breed: breedId,
        shed: capShedId,
        housing_date: '2026-12-02',
        opening_female_count: 900,
        opening_male_count: 100,
      });
    assert.equal(f2Res.status, 201);
    const f2Id = f2Res.body.data._id;

    shedCheck = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds/${capShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(shedCheck.body.data.occupied_birds, 1500);
    assert.equal(shedCheck.body.data.available_capacity, 3500);

    // Reducing Shed max capacity below occupied (1400 < 1500) must be blocked
    const reduceCapRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/sheds/${capShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ max_bird_capacity: 1400 });
    assert.equal(reduceCapRes.status, 400);
    assert.equal(reduceCapRes.body.error.code, 'SHED_CAPACITY_EXCEEDED');

    // Approve Daily Log on Flock 1 (+20 additions, -5 mortality, -10 culling = net +5 birds -> occupied = 1505, available = 3495)
    const dailyRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        logDate: '2026-12-05',
        shed: capShedId,
        flock: f1Id,
        additionsFemale: 20,
        mortalityFemale: 5,
        cullingFemale: 10,
        cullingDisposition: 'Dead',
      });
    assert.equal(dailyRes.status, 201);
    const approveDaily = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/daily-logs/${dailyRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(approveDaily.status, 200);

    // Editing Flock 1 name must NOT cause duplicate capacity deductions
    const editFlockRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/flocks/${f1Id}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ flockName: 'Cap Batch 1 Edited' });
    assert.equal(editFlockRes.status, 200);

    shedCheck = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds/${capShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(shedCheck.body.data.occupied_birds, 1505);
    assert.equal(shedCheck.body.data.available_capacity, 3495);

    // Closing Flock 2 frees its 1000 birds without deleting historical records
    const closeF2 = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${f2Id}/close`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ closureDate: '2026-12-06' });
    assert.equal(closeF2.status, 200);

    shedCheck = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds/${capShedId}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(shedCheck.body.data.occupied_birds, 505);
    assert.equal(shedCheck.body.data.available_capacity, 4495);
  });
});

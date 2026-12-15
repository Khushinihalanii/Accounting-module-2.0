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
import OperationalBatch from '../src/models/OperationalBatch.js';
import CostCentre from '../src/models/CostCentre.js';
import AuditLog from '../src/models/AuditLog.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_flock_master_test';
const TEST_PASS = 'FlockPass123!';

describe('MPWPCL Breeder-Flock / Batch Master – Schema, PK/FK, CostCentre, Age & Safe Close', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let jamaniBranchId;
  let otherBranchId;
  let supervisorToken;
  let noApproveSupToken;
  let accountantToken;

  let activeShedId;
  let inactiveShedId;
  let wrongBranchShedId;
  let activeBreedId;
  let inactiveBreedId;
  let flock1Id;
  let flock2Id;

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
        name: 'Jamani MPWPCL Poultry Unit',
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
        name: 'Other Poultry Co',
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

    const jamaniBranch = await Branch.create({
      company: companyAId,
      name: 'Jamani Breeder Unit',
      code: 'BR-JAM-01',
      status: 'active',
    });
    const otherBranch = await Branch.create({
      company: companyAId,
      name: 'Remote Branch 2',
      code: 'BR-REM-02',
      status: 'active',
    });
    jamaniBranchId = jamaniBranch._id.toString();
    otherBranchId = otherBranch._id.toString();

    const supRole = await Role.create({
      name: 'Breeder Supervisor Full',
      key: `sup_flock_full_${companyAId}`,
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
        'breeder_flocks.delete',
      ],
      status: 'active',
    });

    const supNoApproveRole = await Role.create({
      name: 'Breeder Supervisor NoClose',
      key: `sup_flock_noclose_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.update',
      ],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Only',
      key: `acc_flock_${companyAId}`,
      code: 'ACCOUNTANT',
      company: companyAId,
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const supUser = await User.create({
      name: 'Jamani Supervisor',
      email: 'sup.flock@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [jamaniBranch._id, otherBranch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    await supUser.populate('roles');
    supervisorToken = generateToken(supUser);

    const supNoApproveUser = await User.create({
      name: 'Supervisor Limited',
      email: 'sup.noclose@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supNoApproveRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await supNoApproveUser.populate('roles');
    noApproveSupToken = generateToken(supNoApproveUser);

    const accUser = await User.create({
      name: 'Accountant User',
      email: 'acc.flock@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await accUser.populate('roles');
    accountantToken = generateToken(accUser);

    // Initialize Singleton Jamani Breeder Unit bound to jamaniBranchId
    const unitRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ unitName: 'Jamani Central Breeder Unit', branch: jamaniBranchId });
    assert.equal(unitRes.status, 200);

    // Create active + inactive breeds
    const breedActiveRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breedName: 'Cobb 430Y Parent', speciesCategory: 'Parent Stock - Broiler', status: 'active' });
    assert.equal(breedActiveRes.status, 201);
    assert.equal(breedActiveRes.body.data.breed_master_id, breedActiveRes.body.data._id);
    activeBreedId = breedActiveRes.body.data.breed_master_id;

    const breedInactiveRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breedName: 'Retired Breed X', speciesCategory: 'Other', status: 'inactive' });
    assert.equal(breedInactiveRes.status, 201);
    inactiveBreedId = breedInactiveRes.body.data._id;

    // Create 3 sheds: Jamani Active Shed, Jamani Inactive Shed, Remote Branch Shed
    const s1 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_name: 'Jamani Brooder Shed 1',
        branch_id: jamaniBranchId,
        shed_type: 'Deep Litter',
        max_bird_capacity: 3000,
        status: 'Active',
      });
    assert.equal(s1.status, 201);
    activeShedId = s1.body.data.shed_id;

    const s2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_name: 'Jamani Decommissioned Shed',
        branch_id: jamaniBranchId,
        shed_type: 'Cage',
        max_bird_capacity: 2000,
        status: 'Inactive',
      });
    assert.equal(s2.status, 201);
    inactiveShedId = s2.body.data.shed_id;

    const s3 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_name: 'Remote Branch Shed',
        branch_id: otherBranchId,
        shed_type: 'Cage',
        max_bird_capacity: 2000,
        status: 'Active',
      });
    assert.equal(s3.status, 201);
    wrongBranchShedId = s3.body.data.shed_id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. RBAC isolation & initial empty state with auto-code preview', async () => {
    assert.equal((await request(app).get(`/api/companies/${companyAId}/breeder/flocks`)).status, 401);
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/breeder/flocks`)
          .set('Authorization', `Bearer ${superAdminToken}`)
      ).status,
      200
    );
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/breeder/flocks`)
          .set('Authorization', `Bearer ${accountantToken}`)
      ).status,
      403
    );
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyBId}/breeder/flocks`)
          .set('Authorization', `Bearer ${supervisorToken}`)
      ).status,
      403
    );

    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/flocks?paginated=true`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.flocks.length, 0);

    const codeRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/flocks/next-code`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(codeRes.status, 200);
    assert.equal(codeRes.body.data.code, 'FLK-001');

    // Existing Breed Master active API exposes breed_master_id PK and excludes inactive breeds
    const activeBreedsRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breeds?status=active`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(activeBreedsRes.status, 200);
    assert.equal(activeBreedsRes.body.data.length, 1);
    assert.equal(activeBreedsRes.body.data[0].breed_master_id, activeBreedId);
  });

  test('2. Strict validations on Create (Shed status, Jamani branch, Breed, Capacity, Counts, Lifecycle) & CostCentre link', async () => {
    // Reject inactive shed
    const inactiveShedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: inactiveShedId,
        breed_master_id: activeBreedId,
        housing_date: '2026-11-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        lifecycle_phase: 'Brooding',
      });
    assert.equal(inactiveShedRes.status, 400);
    assert.equal(inactiveShedRes.body.error.code, 'SHED_INACTIVE');

    // Reject shed from outside Jamani Breeder Unit branch
    const wrongBranchRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: wrongBranchShedId,
        breed_master_id: activeBreedId,
        housing_date: '2026-11-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        lifecycle_phase: 'Brooding',
      });
    assert.equal(wrongBranchRes.status, 400);
    assert.equal(wrongBranchRes.body.error.code, 'SHED_UNIT_BRANCH_MISMATCH');

    // Reject inactive breed
    const inactiveBreedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: activeShedId,
        breed_master_id: inactiveBreedId,
        housing_date: '2026-11-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        lifecycle_phase: 'Brooding',
      });
    assert.equal(inactiveBreedRes.status, 400);
    assert.equal(inactiveBreedRes.body.error.code, 'BREED_INACTIVE');

    // Reject negative count & capacity overflow & invalid lifecycle phase
    const negRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: activeShedId,
        breed_master_id: activeBreedId,
        housing_date: '2026-11-01',
        opening_female_count: -5,
        opening_male_count: 100,
        lifecycle_phase: 'Brooding',
      });
    assert.equal(negRes.status, 400);

    const overflowRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: activeShedId,
        breed_master_id: activeBreedId,
        housing_date: '2026-11-01',
        opening_female_count: 2800,
        opening_male_count: 300,
        lifecycle_phase: 'Brooding',
      });
    assert.equal(overflowRes.status, 400);
    assert.equal(overflowRes.body.error.code, 'SHED_CAPACITY_EXCEEDED');

    const badPhaseRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: activeShedId,
        breed_master_id: activeBreedId,
        housing_date: '2026-11-01',
        opening_female_count: 1000,
        opening_male_count: 100,
        lifecycle_phase: 'InvalidPhase',
      });
    assert.equal(badPhaseRes.status, 400);

    // Valid creation using strict 8 business fields (housing date 17 days ago -> 2w 3d age!)
    const seventeenDaysAgo = new Date(Date.now() - 17 * 86400000);
    const housingStr = `${seventeenDaysAgo.getFullYear()}-${String(seventeenDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(seventeenDaysAgo.getDate()).padStart(2, '0')}`;

    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        flock_batch_id: 'FLK-001',
        shed_id: activeShedId,
        breed_master_id: activeBreedId,
        housing_date: housingStr,
        opening_female_count: 2400,
        opening_male_count: 240,
        lifecycle_phase: 'Brooding',
        batch_status: 'Active',
      });
    assert.equal(createRes.status, 201);
    const d = createRes.body.data;
    flock1Id = d._id;
    assert.equal(d.flock_batch_id, 'FLK-001');
    assert.equal(d.shed_id, activeShedId);
    assert.equal(d.breed_master_id, activeBreedId);
    assert.equal(d.opening_female_count, 2400);
    assert.equal(d.opening_male_count, 240);
    assert.equal(d.lifecycle_phase, 'Brooding');
    assert.equal(d.batch_status, 'Active');
    assert.equal(d.age.weeks, 2);
    assert.equal(d.age.days, 3);
    assert.ok(d.costCentre?._id);
    assert.notEqual(String(d.costCentre._id), String(d.flock_batch_id));
    assert.equal(d.operationalBatch.batchType, 'Breeder Flock');

    const ccDoc = await CostCentre.findById(d.costCentre._id).lean();
    assert.equal(ccDoc.code, 'CC-FLK-001');
  });

  test('3. Paginated List, Search/Filters, View, Edit locks (ID, Shed, Breed), and AuditLog', async () => {
    // Create a second active flock for pagination/filter test
    const create2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        shed_id: activeShedId,
        breed_master_id: activeBreedId,
        housing_date: '2026-10-01',
        opening_female_count: 200,
        opening_male_count: 20,
        lifecycle_phase: 'Growing',
        batch_status: 'Active',
      });
    assert.equal(create2.status, 201);
    flock2Id = create2.body.data._id;
    assert.equal(create2.body.data.flock_batch_id, 'FLK-002');

    // Filter by lifecycle_phase=Growing & search=Brooder Shed
    const filterRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/flocks?paginated=true&page=1&limit=5&lifecycle_phase=Growing&search=Brooder`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(filterRes.status, 200);
    assert.equal(filterRes.body.data.flocks.length, 1);
    assert.equal(filterRes.body.data.flocks[0].flock_batch_id, 'FLK-002');

    // View detail
    const viewRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.body.data.shed.shedName, 'Jamani Brooder Shed 1');
    assert.equal(viewRes.body.data.breed.breedName, 'Cobb 430Y Parent');

    // Edit rejects flock_batch_id mutation, breed change, and shed transfer
    const mutIdRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ flock_batch_id: 'FLK-999' });
    assert.equal(mutIdRes.status, 400);

    const mutBreedRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breed_master_id: inactiveBreedId });
    assert.equal(mutBreedRes.status, 400);

    const mutShedRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ shed_id: wrongBranchShedId });
    assert.equal(mutShedRes.status, 400);
    assert.equal(mutShedRes.body.error.code, 'SHED_TRANSFER_LOCKED');

    // Valid Edit updates permitted fields while preserving flock_batch_id, shed, breed
    const validEdit = await request(app)
      .put(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        lifecycle_phase: 'Growing',
        opening_female_count: 2350,
        opening_male_count: 235,
      });
    assert.equal(validEdit.status, 200);
    assert.equal(validEdit.body.data.flock_batch_id, 'FLK-001');
    assert.equal(validEdit.body.data.lifecycle_phase, 'Growing');
    assert.equal(validEdit.body.data.opening_female_count, 2350);
  });

  test('4. Safe Close preserves history, blocks edits/hard-delete, and checks operational refs before delete', async () => {
    // Supervisor without breeder_flocks.approve cannot close
    const deniedClose = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}/close`)
      .set('Authorization', `Bearer ${noApproveSupToken}`)
      .send({});
    assert.equal(deniedClose.status, 403);

    // Insert operational daily log on flock2Id -> hard delete must be blocked cleanly!
    const db = mongoose.connection.db;
    await db.collection('breeder_daily_logs').insertOne({
      company: new mongoose.Types.ObjectId(companyAId),
      flock: new mongoose.Types.ObjectId(flock2Id),
      logDate: new Date(),
      status: 'posted',
    });

    const delWithOpRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/flocks/${flock2Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(delWithOpRes.status, 409);
    assert.equal(delWithOpRes.body.error.code, 'FLOCK_IN_USE');

    // Safe Close succeeds on flock1Id
    const closeRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}/close`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ closureDate: '2026-12-14' });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.batch_status, 'Closed');
    assert.equal(closeRes.body.data.status, 'closed');

    // Closed flock cannot be edited or hard-deleted, OperationalBatch synced closed
    const editClosed = await request(app)
      .put(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ lifecycle_phase: 'Laying' });
    assert.equal(editClosed.status, 409);
    assert.equal(editClosed.body.error.code, 'FLOCK_CLOSED');

    const delClosed = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/flocks/${flock1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(delClosed.status, 409);

    const flockDoc = await BreederFlock.findById(flock1Id).lean();
    assert.ok(flockDoc);
    const opBatch = await OperationalBatch.findById(flockDoc.operationalBatch).lean();
    assert.equal(opBatch.status, 'closed');

    const audits = await AuditLog.find({ company: companyAId, targetId: flockDoc._id }).lean();
    const actions = audits.map((a) => a.action);
    assert.ok(actions.includes('BREEDER_FLOCK_CREATED'));
    assert.ok(actions.includes('BREEDER_FLOCK_UPDATED'));
    assert.ok(actions.includes('BREEDER_FLOCK_CLOSED'));

    // Also block hard delete when linked to breeder_shed_feed_details, breeder_egg_gradings, or breeder_egg_dispatches
    for (const opCol of ['breeder_shed_feed_details', 'breeder_egg_gradings', 'breeder_egg_dispatches']) {
      const fTempRes = await request(app)
        .post(`/api/companies/${companyAId}/breeder/flocks`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .send({
          shed_id: activeShedId,
          breed_master_id: activeBreedId,
          housing_date: '2026-12-02',
          opening_female_count: 100,
          opening_male_count: 10,
          lifecycle_phase: 'Brooding',
        });
      assert.equal(fTempRes.status, 201);
      const tempFlockId = fTempRes.body.data._id;

      // Cross-branch delete denied (403) when X-Branch-Id doesn't match flock branch
      const wrongBranchFlockDel = await request(app)
        .delete(`/api/companies/${companyAId}/breeder/flocks/${tempFlockId}`)
        .set('Authorization', `Bearer ${supervisorToken}`)
        .set('X-Branch-Id', otherBranchId);
      assert.equal(wrongBranchFlockDel.status, 403);

      await db.collection(opCol).insertOne({
        company: new mongoose.Types.ObjectId(companyAId),
        flock: new mongoose.Types.ObjectId(tempFlockId),
        createdAt: new Date(),
      });
      const blockRes = await request(app)
        .delete(`/api/companies/${companyAId}/breeder/flocks/${tempFlockId}`)
        .set('Authorization', `Bearer ${supervisorToken}`);
      assert.equal(blockRes.status, 409);
      assert.equal(blockRes.body.error.code, 'FLOCK_IN_USE');
    }
  });
});

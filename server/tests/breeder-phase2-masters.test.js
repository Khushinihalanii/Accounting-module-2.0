import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Warehouse from '../src/models/Warehouse.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import CostCentre from '../src/models/CostCentre.js';
import OperationalBatch from '../src/models/OperationalBatch.js';
import BreederUnitConfig from '../src/models/BreederUnitConfig.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_phase2_test';

describe('MPWPCL Breeder Module Phase 2 – Foundation, RBAC & Masters', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let branchAId;
  let warehouseAId;
  let companyBBranchId;
  let companyAAdminToken;
  let companyBAdminToken;
  let deniedUpdateUserToken;
  let accountantToken;

  let createdBreedId;
  let createdShedId;
  let createdFlockId;
  let linkedOperationalBatchId;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    const superAdminRole = await Role.findOne({ key: 'super_admin' });

    const superAdmin = await User.create({
      name: 'Super Admin Test',
      email: 'superadmin.breeder.test@fids.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [superAdminRole._id],
      isSuperAdmin: true,
      status: 'active',
    });
    await superAdmin.populate('roles');
    superAdminToken = generateToken(superAdmin);

    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'MPWPCL Agro Breeder Co',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compARes.status, 201);
    const companyA = compARes.body.data.company;
    const companyAAdminRoleId = compARes.body.data.companyAdminRole._id;
    companyAId = companyA._id.toString();

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Unrelated Subsidiary Co',
        country: 'India',
        state: 'Maharashtra',
        city: 'Pune',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compBRes.status, 201);
    const companyB = compBRes.body.data.company;
    const companyBAdminRoleId = compBRes.body.data.companyAdminRole._id;
    companyBId = companyB._id.toString();

    const accountantRole = await Role.create({
      name: 'Accountant',
      key: `accountant_${companyA._id}`,
      code: 'ACC',
      company: companyA._id,
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      status: 'active',
    });

    const branchA = await Branch.create({
      company: companyA._id,
      name: 'Bhopal Breeder Farm Branch',
      code: 'BR-BPL',
      status: 'active',
    });
    branchAId = branchA._id.toString();

    const branchB = await Branch.create({
      company: companyB._id,
      name: 'Pune External Branch',
      code: 'BR-PNQ',
      status: 'active',
    });
    companyBBranchId = branchB._id.toString();

    const whA = await Warehouse.create({
      company: companyA._id,
      branch: branchA._id,
      name: 'Finished Feed Godown',
      code: 'WH-FEED-01',
      status: 'active',
    });
    warehouseAId = whA._id.toString();

    const supervisorARole = await Role.create({
      name: 'Breeder Supervisor',
      key: `supervisor_a_${companyA._id}`,
      code: 'SUPERVISOR',
      company: companyA._id,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_masters.update',
        'breeder_masters.delete',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_sheds.update',
        'breeder_sheds.delete',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.update',
        'breeder_flocks.approve',
        'breeder_flocks.delete',
      ],
      status: 'active',
    });

    const supervisorBRole = await Role.create({
      name: 'Breeder Supervisor',
      key: `supervisor_b_${companyB._id}`,
      code: 'SUPERVISOR',
      company: companyB._id,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_masters.update',
        'breeder_sheds.read',
        'breeder_flocks.read',
      ],
      status: 'active',
    });

    const adminA = await User.create({
      name: 'Company A Breeder Supervisor',
      email: 'admin.a@breeder.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [companyAAdminRoleId, supervisorARole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA._id],
      defaultBranch: branchA._id,
      allBranchesAccess: true,
      status: 'active',
    });
    await adminA.populate('roles');
    companyAAdminToken = generateToken(adminA);

    const adminB = await User.create({
      name: 'Company B Breeder Supervisor',
      email: 'admin.b@breeder.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [companyBAdminRoleId, supervisorBRole._id],
      assignedCompanies: [companyB._id],
      assignedBranches: [branchB._id],
      defaultBranch: branchB._id,
      allBranchesAccess: true,
      status: 'active',
    });
    await adminB.populate('roles');
    companyBAdminToken = generateToken(adminB);

    const deniedUser = await User.create({
      name: 'Restricted Breeder Supervisor',
      email: 'restricted.editor@breeder.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [supervisorARole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA._id],
      defaultBranch: branchA._id,
      allBranchesAccess: true,
      permissionOverrides: ['-breeder_masters.update', '-breeder_flocks.approve'],
      status: 'active',
    });
    await deniedUser.populate('roles');
    deniedUpdateUserToken = generateToken(deniedUser);

    const accountant = await User.create({
      name: 'General Accountant',
      email: 'accountant@breeder.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [accountantRole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA._id],
      defaultBranch: branchA._id,
      allBranchesAccess: false,
      status: 'active',
    });
    await accountant.populate('roles');
    accountantToken = generateToken(accountant);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  test('1. Authorized Super Admin and Company Admin access Breeder unit & lookups cleanly', async () => {
    const saBreederRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saBreederRes.status, 200);
    assert.equal(saBreederRes.body.data.singletonKey, 'GLOBAL_BREEDER_UNIT');

    const saLookupRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/lookups`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saLookupRes.status, 200);
    assert.ok(Array.isArray(saLookupRes.body.data.branches));

    const supBreederRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(supBreederRes.status, 200);
    assert.equal(supBreederRes.body.data.singletonKey, 'GLOBAL_BREEDER_UNIT');

    const supLookupRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/lookups`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(supLookupRes.status, 200);
    assert.ok(Array.isArray(supLookupRes.body.data.branches));
  });

  test('2. Singleton BreederUnitConfig auto-initializes ONCE and forbids POST/DELETE + schema duplicate', async () => {
    const getRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.singletonKey, 'GLOBAL_BREEDER_UNIT');
    assert.equal(getRes.body.data.unitCode, 'BRU-001');

    // POST /unit & DELETE /unit must not exist
    const postRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({ unitName: 'Second Breeder Unit' });
    assert.equal(postRes.status, 404);

    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(delRes.status, 404);

    // Direct schema-level second unit creation is rejected
    await assert.rejects(
      () =>
        BreederUnitConfig.create({
          unitCode: 'BRU-002',
          unitName: 'Illegal Duplicate Unit',
          company: new mongoose.Types.ObjectId(companyAId),
        }),
      (err) => err.code === 'SINGLETON_BREEDER_UNIT_EXISTS' || err.code === 11000
    );
  });

  test('3. Singleton BreederUnitConfig updates valid company refs and rejects cross-company refs & access', async () => {
    const badRefRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({ branch: companyBBranchId });
    assert.equal(badRefRes.status, 400);

    const putRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        unitName: 'MPWPCL Central Poultry Breeder Farm',
        branch: branchAId,
        biosecurityLevel: 'Strict',
        warehouses: { finishedFeed: warehouseAId },
      });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.body.data.unitName, 'MPWPCL Central Poultry Breeder Farm');
    assert.equal(putRes.body.data.branch._id, branchAId);
    assert.equal(putRes.body.data.warehouses.finishedFeed._id, warehouseAId);

    // Company B cannot read or overwrite global singleton unit already bound to Company A
    const compBRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/unit`)
      .set('Authorization', `Bearer ${companyBAdminToken}`);
    assert.equal(compBRes.status, 409);

    // Cross-company route tamper fails at requireCompanyAccess
    const crossCompanyRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/breeds`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(crossCompanyRes.status, 403);
  });

  test('4. RBAC deny overrides and Accountant permission isolation', async () => {
    const deniedUpdateRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${deniedUpdateUserToken}`)
      .send({ unitName: 'Attempt Bypass' });
    assert.equal(deniedUpdateRes.status, 403);

    const accountantBreederRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accountantBreederRes.status, 403);

    // Accountant still retains Financial Ledgers permission
    const accountantLedgerRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accountantLedgerRes.status, 200);
  });

  test('5. Breed Master auto-code generation, validation, and immutability', async () => {
    const codeRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breeds/next-code`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(codeRes.status, 200);
    assert.equal(codeRes.body.data.code, 'BRD-001');

    // Invalid week order
    const invalidRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        breedName: 'Bad Week Breed',
        layStartWeek: 35,
        peakLayWeek: 30,
        depletionWeek: 65,
      });
    assert.equal(invalidRes.status, 400);

    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        breedName: 'Cobb 430Y Parent Stock',
        speciesCategory: 'Parent Stock - Broiler',
        maleFemaleRatio: 10,
        layStartWeek: 24,
        peakLayWeek: 32,
        depletionWeek: 68,
        weeklyStandards: [
          { weekNumber: 24, stdHenDayPct: 12, stdHatchingEggPct: 60, stdFeedGmsPerBird: 135 },
          { weekNumber: 32, stdHenDayPct: 86, stdHatchingEggPct: 93, stdFeedGmsPerBird: 162 },
        ],
      });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.breedCode, 'BRD-001');
    createdBreedId = createRes.body.data._id;

    // Code immutability check
    const immRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/breeds/${createdBreedId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({ breedCode: 'BRD-999' });
    assert.equal(immRes.status, 400);
  });

  test('6. Shed Master creates SHD-001 with auto-provisioned CostCentre', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        shedName: 'Brooding House Alpha',
        shedType: 'Deep Litter',
        capacityBirds: 3000,
      });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.shedCode, 'SHD-001');
    assert.ok(createRes.body.data.costCentre?._id, 'Shed should have linked CostCentre');
    createdShedId = createRes.body.data._id;

    const ccDoc = await CostCentre.findById(createRes.body.data.costCentre._id);
    assert.ok(ccDoc);
    assert.equal(ccDoc.code, 'CC-SHD-001');
  });

  test('7. Flock Master capacity guard, 1:1 OperationalBatch linkage, referential delete guards, and closure', async () => {
    // Reject exceeding shed capacity
    const overflowRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        flockName: 'Overflow Flock',
        breed: createdBreedId,
        placementDate: '2026-04-10',
        openingMaleCount: 400,
        openingFemaleCount: 3000,
        currentSheds: [{ shed: createdShedId, maleCount: 400, femaleCount: 3000 }],
      });
    assert.equal(overflowRes.status, 400);
    assert.equal(overflowRes.body.error.code, 'SHED_CAPACITY_EXCEEDED');

    // Valid flock creation
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        flockName: 'Cobb Parent Batch 2026-01',
        breed: createdBreedId,
        placementDate: '2026-04-10',
        openingMaleCount: 250,
        openingFemaleCount: 2500,
        currentSheds: [{ shed: createdShedId, maleCount: 250, femaleCount: 2500 }],
      });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.flockCode, 'FLK-001');
    assert.equal(createRes.body.data.liveFemaleCount, 2500);
    assert.equal(createRes.body.data.operationalBatch.batchType, 'Breeder Flock');
    assert.equal(createRes.body.data.operationalBatch.status, 'active');
    assert.ok(createRes.body.data.costCentre?._id);

    createdFlockId = createRes.body.data._id;
    linkedOperationalBatchId = createRes.body.data.operationalBatch._id;

    // Cannot delete referenced breed or shed
    const delBreedRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/breeds/${createdBreedId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(delBreedRes.status, 409);

    const delShedRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/sheds/${createdShedId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(delShedRes.status, 409);

    // Denied user cannot close flock
    const deniedCloseRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${createdFlockId}/close`)
      .set('Authorization', `Bearer ${deniedUpdateUserToken}`)
      .send({});
    assert.equal(deniedCloseRes.status, 403);

    // Admin closes flock -> syncs OperationalBatch to Completed
    const closeRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/flocks/${createdFlockId}/close`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({ closureDate: '2026-12-01', remarks: 'Depletion completed' });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.status, 'closed');
    assert.equal(closeRes.body.data.lifecycleStage, 'Closed');

    const batchDoc = await OperationalBatch.findById(linkedOperationalBatchId);
    assert.equal(batchDoc.status, 'closed');

    // Closed flock cannot be deleted
    const delFlockRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/flocks/${createdFlockId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);
    assert.equal(delFlockRes.status, 409);
  });
});

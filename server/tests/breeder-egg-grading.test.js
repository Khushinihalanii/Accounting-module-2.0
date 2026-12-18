import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import Voucher from '../src/models/Voucher.js';
import BreederDailyLog from '../src/models/BreederDailyLog.js';
import BreederEggGrading from '../src/models/BreederEggGrading.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_egg_grading_test';
const TEST_PASS = 'EggGradingPass123!';

describe('Breeder Operations – Daily Egg Grading API, Validations, Workflow & Inventory Isolation', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let branchAId;
  let branchBId;

  let fullSupToken;
  let readOnlySupToken;
  let creatorNoApproveToken;
  let accountantToken;

  let dailyLog1Id;
  let dailyLog2Id;
  let crossCoDailyLogId;

  let createdGrading1Id;
  let createdGrading2Id;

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
        name: 'MPWPCL Egg Co A',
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
        name: 'External Egg Co B',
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
      name: 'Bhopal Egg Branch',
      code: 'BR-BPL-E1',
      status: 'active',
    });
    branchAId = branchA._id.toString();

    const branchB = await Branch.create({
      company: companyBId,
      name: 'Anand Egg Branch',
      code: 'BR-AND-E1',
      status: 'active',
    });
    branchBId = branchB._id.toString();

    const fullSupRole = await Role.create({
      name: 'Full Egg Supervisor',
      key: `sup_egg_full_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_egg_grading.read',
        'breeder_egg_grading.create',
        'breeder_egg_grading.update',
        'breeder_egg_grading.approve',
      ],
      status: 'active',
    });

    const readSupRole = await Role.create({
      name: 'Read Only Egg Supervisor',
      key: `sup_egg_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_egg_grading.read'],
      status: 'active',
    });

    const creatorSupRole = await Role.create({
      name: 'Entry Egg Supervisor',
      key: `sup_egg_entry_${companyAId}`,
      code: 'SUP_ENTRY',
      company: companyAId,
      permissions: [
        'breeder_egg_grading.read',
        'breeder_egg_grading.create',
        'breeder_egg_grading.update',
      ],
      status: 'active',
    });

    const supCoBRole = await Role.create({
      name: 'CoB Supervisor',
      key: `sup_egg_cob_${companyBId}`,
      code: 'SUPERVISOR',
      company: companyBId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_egg_grading.read',
        'breeder_egg_grading.create',
      ],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Role',
      key: `acc_egg_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const [fullSupUser, readSupUser, creatorSupUser, supCoBUser, accUser] = await Promise.all([
      User.create({
        name: 'Full Egg Supervisor',
        email: 'full.egg@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [fullSupRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [branchA._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Read Egg Supervisor',
        email: 'read.egg@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [readSupRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Entry Egg Supervisor',
        email: 'entry.egg@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [creatorSupRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'CoB Egg Supervisor',
        email: 'cob.egg@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [supCoBRole._id],
        assignedCompanies: [companyBId],
        assignedBranches: [branchB._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Accountant User',
        email: 'acc.egg@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [accRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
    ]);

    await Promise.all([
      fullSupUser.populate('roles'),
      readSupUser.populate('roles'),
      creatorSupUser.populate('roles'),
      supCoBUser.populate('roles'),
      accUser.populate('roles'),
    ]);

    fullSupToken = generateToken(fullSupUser);
    readOnlySupToken = generateToken(readSupUser);
    creatorNoApproveToken = generateToken(creatorSupUser);
    const supCoBToken = generateToken(supCoBUser);
    accountantToken = generateToken(accUser);

    // Seed Company A masters & 2 Daily Logs
    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ breedName: 'Cobb 430' });
    assert.equal(breedRes.status, 201);

    const shedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        shedName: 'Layer Shed A1',
        branch_id: branchAId,
        shedType: 'Deep Litter',
        capacityBirds: 5000,
        status: 'active',
      });
    assert.equal(shedRes.status, 201);
    const shedAId = shedRes.body.data._id;

    const flockRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Egg Layer Batch 01',
        breed: breedRes.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 150,
        openingFemaleCount: 1500,
        liveMaleCount: 150,
        liveFemaleCount: 1500,
        currentSheds: [{ shed: shedAId, maleCount: 150, femaleCount: 1500 }],
      });
    assert.equal(flockRes.status, 201);
    const flockAId = flockRes.body.data._id;

    const log1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-13',
        shed: shedAId,
        flock: flockAId,
        mortalityFemale: 1,
        mortalityMale: 0,
      });
    assert.equal(log1Res.status, 201);
    dailyLog1Id = log1Res.body.data._id;

    const log2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-14',
        shed: shedAId,
        flock: flockAId,
        mortalityFemale: 0,
        mortalityMale: 0,
      });
    assert.equal(log2Res.status, 201);
    dailyLog2Id = log2Res.body.data._id;

    // Seed Company B Daily Log for cross-company isolation tests
    const breedBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({ breedName: 'Ross 308' });
    assert.equal(breedBRes.status, 201);

    const shedBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        shedName: 'External Shed B1',
        branch_id: branchBId,
        shedType: 'Cage',
        capacityBirds: 3000,
        status: 'active',
      });
    assert.equal(shedBRes.status, 201);
    const shedBId = shedBRes.body.data._id;

    const flockBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        flockName: 'External Flock B1',
        breed: breedBRes.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 80,
        openingFemaleCount: 800,
        liveMaleCount: 80,
        liveFemaleCount: 800,
        currentSheds: [{ shed: shedBId, maleCount: 80, femaleCount: 800 }],
      });
    assert.equal(flockBRes.status, 201);

    const logBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        logDate: '2026-12-14',
        shed: shedBId,
        flock: flockBRes.body.data._id,
      });
    assert.equal(logBRes.status, 201);
    crossCoDailyLogId = logBRes.body.data._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. RBAC, Company & Branch Data Isolation', async () => {
    // Super Admin allowed & Accountant blocked from Breeder egg grading APIs
    const saRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saRes.status, 200);

    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 403);

    // Read-only supervisor can list options and gradings, but cannot create
    const optionsRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/egg-gradings/daily-log-options`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(optionsRes.status, 200);
    assert.equal(optionsRes.body.data.dailyLogs.length, 2);

    const forbiddenCreate = await request(app)
      .post(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${readOnlySupToken}`)
      .send({
        dailyLog: dailyLog1Id,
        hatchingEggs: 500,
        commercialTableEggs: 100,
        crackedEggs: 10,
        wasteEggs: 5,
      });
    assert.equal(forbiddenCreate.status, 403);

    // Cross-company access blocked
    const crossCompanyRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(crossCompanyRes.status, 403);
  });

  test('2. Validations: rejects negative quantities, decimal quantities, and invalid daily log references', async () => {
    const baseEndpoint = `/api/companies/${companyAId}/breeder/egg-gradings`;

    // Negative integer rejected
    const negRes = await request(app)
      .post(baseEndpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: dailyLog1Id,
        hatchingEggs: -5,
        commercialTableEggs: 100,
        crackedEggs: 10,
        wasteEggs: 5,
      });
    assert.equal(negRes.status, 400);

    // Decimal float rejected
    const decRes = await request(app)
      .post(baseEndpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: dailyLog1Id,
        hatchingEggs: 100,
        commercialTableEggs: 12.5,
        crackedEggs: 5,
        wasteEggs: 2,
      });
    assert.equal(decRes.status, 400);

    // Decimal string rejected
    const decStrRes = await request(app)
      .post(baseEndpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: dailyLog1Id,
        hatchingEggs: 100,
        commercialTableEggs: 50,
        crackedEggs: '3.0',
        wasteEggs: 2,
      });
    assert.equal(decStrRes.status, 400);

    // Malformed dailyLog ID rejected
    const badLogIdRes = await request(app)
      .post(baseEndpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: 'not-an-object-id',
        hatchingEggs: 100,
        commercialTableEggs: 50,
        crackedEggs: 5,
        wasteEggs: 2,
      });
    assert.equal(badLogIdRes.status, 400);

    // Non-existent dailyLog ID rejected
    const missingLogRes = await request(app)
      .post(baseEndpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: new mongoose.Types.ObjectId().toString(),
        hatchingEggs: 100,
        commercialTableEggs: 50,
        crackedEggs: 5,
        wasteEggs: 2,
      });
    assert.equal(missingLogRes.status, 400);

    // Cross-company dailyLog ID rejected
    const crossLogRes = await request(app)
      .post(baseEndpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: crossCoDailyLogId,
        hatchingEggs: 100,
        commercialTableEggs: 50,
        crackedEggs: 5,
        wasteEggs: 2,
      });
    assert.equal(crossLogRes.status, 400);
  });

  test('3. Create record, server-side Total calculation, MongoDB persistence & Duplicate prevention', async () => {
    // Confirm BreederDailyLog does not currently hold a collected egg total field
    const rawLog1 = await BreederDailyLog.findById(dailyLog1Id).lean();
    assert.equal(rawLog1.totalEggsCollected, undefined);

    // Create egg grading record (including a forged client totalEggs = 99999 to confirm server recalculation)
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        dailyLog: dailyLog1Id,
        hatchingEggs: 920,
        commercialTableEggs: 185,
        crackedEggs: 18,
        wasteEggs: 7,
        totalEggs: 99999,
        remarks: 'Morning collection graded in egg room',
      });
    assert.equal(createRes.status, 201);
    const created = createRes.body.data;
    createdGrading1Id = created._id;

    assert.equal(created.eggGradingId, 'EGD-0001');
    assert.equal(created.status, 'draft');
    assert.equal(created.logDateKey, '2026-12-13');
    assert.equal(created.hatchingEggs, 920);
    assert.equal(created.commercialTableEggs, 185);
    assert.equal(created.crackedEggs, 18);
    assert.equal(created.wasteEggs, 7);
    assert.equal(created.totalEggs, 1130);

    // Verify permanent persistence via fresh GET (simulating page reload)
    const reloadRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/egg-gradings?search=EGD-0001`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(reloadRes.status, 200);
    assert.equal(reloadRes.body.data.eggGradings.length, 1);
    assert.equal(reloadRes.body.data.eggGradings[0].totalEggs, 1130);

    // Duplicate egg grading for the same daily log must be rejected with 409
    const dupRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        dailyLog: dailyLog1Id,
        hatchingEggs: 100,
        commercialTableEggs: 20,
        crackedEggs: 1,
        wasteEggs: 1,
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_EGG_GRADING');

    // Create second draft record on dailyLog2 and test Draft Delete
    const create2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/egg-gradings`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        dailyLog: dailyLog2Id,
        hatchingEggs: 950,
        commercialTableEggs: 160,
        crackedEggs: 12,
        wasteEggs: 8,
      });
    assert.equal(create2Res.status, 201);
    createdGrading2Id = create2Res.body.data._id;
    assert.equal(create2Res.body.data.eggGradingId, 'EGD-0002');
    assert.equal(create2Res.body.data.totalEggs, 1130);

    const delDraftRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading2Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(delDraftRes.status, 200);
    const afterDelCheck = await BreederEggGrading.findById(createdGrading2Id);
    assert.equal(afterDelCheck, null);
  });

  test('4. Draft -> Submit -> Approve Workflow, Edit Restrictions & Zero Inventory/Accounting Mutation', async () => {
    // Update draft and confirm total recalculates cleanly
    const updateDraftRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        hatchingEggs: 940,
        commercialTableEggs: 180,
        crackedEggs: 15,
        wasteEggs: 5,
      });
    assert.equal(updateDraftRes.status, 200);
    assert.equal(updateDraftRes.body.data.totalEggs, 1140);

    // Direct status jump via PUT blocked
    const hijackRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ status: 'approved' });
    assert.equal(hijackRes.status, 400);

    // Submit for approval
    const submitRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.status, 'pending_approval');

    // Pending approval record cannot be edited or deleted
    const editPendingRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ hatchingEggs: 900 });
    assert.equal(editPendingRes.status, 409);

    const delPendingRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delPendingRes.status, 409);

    // Creator without approve permission is blocked
    const forbiddenApproveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}/approve`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(forbiddenApproveRes.status, 403);

    // Full supervisor approves
    const approveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.equal(approveRes.body.data.inventorySyncStatus, 'pending_integration');
    assert.equal(approveRes.body.data.inventoryVoucherRef, null);

    // Approved record cannot be edited, deleted, or re-approved
    const editApprovedRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ hatchingEggs: 100 });
    assert.equal(editApprovedRes.status, 409);

    const delApprovedRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delApprovedRes.status, 409);

    const reApproveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/egg-gradings/${createdGrading1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(reApproveRes.status, 409);

    // Strictly verify ZERO egg stock creation, inventory transactions, or accounting vouchers
    const [stockCount, movementCount, invVoucherCount, acctVoucherCount] = await Promise.all([
      StockItem.countDocuments({ company: companyAId }),
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
      Voucher.countDocuments({ company: companyAId }),
    ]);
    assert.equal(stockCount, 0);
    assert.equal(movementCount, 0);
    assert.equal(invVoucherCount, 0);
    assert.equal(acctVoucherCount, 0);
  });
});

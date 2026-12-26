import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AuditLog from '../src/models/AuditLog.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_curve_master_test';
const TEST_PASS = 'CurvePass123!';

describe('MPWPCL Breeder-Breed Standard Curve Master – Schema, PK/FK, Validations & CRUD', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let supervisorToken;
  let supervisorReadOnlyToken;
  let accountantToken;

  let breedA1Id;
  let breedA2Id;
  let breedBId;
  let curve1Id;
  let curve2Id;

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
        name: 'Curve Test Poultry A',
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
        name: 'External Poultry B',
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

    const supFullRole = await Role.create({
      name: 'Supervisor',
      key: `sup_curve_full_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_masters.update',
      ],
      status: 'active',
    });

    const supReadRole = await Role.create({
      name: 'Supervisor Reader',
      key: `sup_curve_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_masters.read'],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant',
      key: `acc_curve_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const supB = await Role.create({
      name: 'Supervisor B',
      key: `sup_curve_b_${companyBId}`,
      code: 'SUP_B',
      company: companyBId,
      permissions: ['breeder_masters.read', 'breeder_masters.create'],
      status: 'active',
    });

    const supUser = await User.create({
      name: 'Curve Supervisor',
      email: 'sup.curve@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supFullRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await supUser.populate('roles');
    supervisorToken = generateToken(supUser);

    const supReadUser = await User.create({
      name: 'Curve ReadOnly Sup',
      email: 'sup.curveread@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supReadRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await supReadUser.populate('roles');
    supervisorReadOnlyToken = generateToken(supReadUser);

    const accUser = await User.create({
      name: 'Curve Accountant',
      email: 'acc.curve@mpwpcl.local',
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
      email: 'supb.curve@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supB._id],
      assignedCompanies: [companyBId],
      allBranchesAccess: true,
      status: 'active',
    });
    await supBUser.populate('roles');
    const supBToken = generateToken(supBUser);

    const bA1 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breedName: 'Cobb 430Y Broiler Parent' });
    assert.equal(bA1.status, 201);
    breedA1Id = bA1.body.data._id;

    const bA2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breedName: 'Ross 308 Parent Stock' });
    assert.equal(bA2.status, 201);
    breedA2Id = bA2.body.data._id;

    const bB = await request(app)
      .post(`/api/companies/${companyBId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supBToken}`)
      .send({ breedName: 'External Breed B' });
    assert.equal(bB.status, 201);
    breedBId = bB.body.data._id;
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Authorization & empty initial state (no seeded/invented curves)', async () => {
    const unauth = await request(app).get(`/api/companies/${companyAId}/breeder/breed-standard-curves`);
    assert.equal(unauth.status, 401);

    const saRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saRes.status, 403);

    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 403);

    const crossRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(crossRes.status, 403);

    // Read-only supervisor cannot create
    const readOnlyPost = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorReadOnlyToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 25,
        std_hdp_pct: 70,
        std_hatchable_egg_pct: 80,
        std_cum_mortality_pct: 2,
      });
    assert.equal(readOnlyPost.status, 403);

    // Initial state is empty (never seeded with invented values)
    const emptyRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.body.data.curves.length, 0);
    assert.equal(emptyRes.body.data.pagination.total, 0);
  });

  test('2. Add Standard Curve enforces FK, week positivity, 0-100 pct range, and Breed+AgeWeek uniqueness', async () => {
    // Cross-company breed_master_id -> 400
    const crossBreed = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedBId,
        age_week: 24,
        std_hdp_pct: 50,
        std_hatchable_egg_pct: 80,
        std_cum_mortality_pct: 1.5,
      });
    assert.equal(crossBreed.status, 400);

    // Non-positive or decimal age_week -> 400
    const zeroWeek = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 0,
        std_hdp_pct: 50,
        std_hatchable_egg_pct: 80,
        std_cum_mortality_pct: 1.5,
      });
    assert.equal(zeroWeek.status, 400);

    const floatWeek = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 24.5,
        std_hdp_pct: 50,
        std_hatchable_egg_pct: 80,
        std_cum_mortality_pct: 1.5,
      });
    assert.equal(floatWeek.status, 400);

    // Percentage > 100 or < 0 or missing -> 400
    const badPctHigh = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 24,
        std_hdp_pct: 105,
        std_hatchable_egg_pct: 80,
        std_cum_mortality_pct: 1.5,
      });
    assert.equal(badPctHigh.status, 400);

    const missingPct = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 24,
        std_hdp_pct: 50,
      });
    assert.equal(missingPct.status, 400);

    // Preview next auto-generated Curve ID twice without consuming sequence
    const preview1 = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves/next-code`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(preview1.status, 200);
    assert.equal(preview1.body.data.code, 'CUR-001');

    const preview2 = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves/next-code`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(preview2.status, 200);
    assert.equal(preview2.body.data.code, 'CUR-001');

    // Valid curve 1 -> 201 (system-generated CUR-001)
    const c1 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 28,
        std_hdp_pct: 79.4,
        std_hatchable_egg_pct: 87.2,
        std_cum_mortality_pct: 2.1,
      });
    assert.equal(c1.status, 201);
    curve1Id = c1.body.data._id;
    assert.equal(c1.body.data.curve_id, 'CUR-001');
    assert.equal(c1.body.data.curveCode, 'CUR-001');
    assert.equal(c1.body.data.breed_master_id, breedA1Id);
    assert.equal(c1.body.data.age_week, 28);
    assert.equal(c1.body.data.std_hdp_pct, 79.4);

    // Duplicate (breedA1Id, week 28) -> 409 DUPLICATE_BREED_AGE_WEEK
    const dup = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        age_week: 28,
        std_hdp_pct: 80,
        std_hatchable_egg_pct: 88,
        std_cum_mortality_pct: 2.0,
      });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'DUPLICATE_BREED_AGE_WEEK');

    // Same week (28) allowed for a different breed (breedA2Id) -> 201
    const c2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA2Id,
        age_week: 28,
        std_hdp_pct: 81.0,
        std_hatchable_egg_pct: 89.5,
        std_cum_mortality_pct: 1.8,
      });
    assert.equal(c2.status, 201);
    curve2Id = c2.body.data._id;
    assert.equal(c2.body.data.curve_id, 'CUR-002');
  });

  test('3. List (search/filter/pagination), View, Edit & immutable curve_id protection + AuditLog', async () => {
    const paged = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves?page=1&limit=1`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(paged.status, 200);
    assert.equal(paged.body.data.curves.length, 1);
    assert.equal(paged.body.data.pagination.total, 2);
    assert.equal(paged.body.data.pagination.pages, 2);

    const byBreed = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves?breed_master_id=${breedA2Id}&age_week=28`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(byBreed.status, 200);
    assert.equal(byBreed.body.data.curves.length, 1);
    assert.equal(byBreed.body.data.curves[0]._id, curve2Id);
    assert.equal(byBreed.body.data.curves[0].curve_id, 'CUR-002');

    const byCurveSearch = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves?search=CUR-002`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(byCurveSearch.status, 200);
    assert.equal(byCurveSearch.body.data.curves.length, 1);

    const bySearch = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves?search=Ross`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(bySearch.status, 200);
    assert.equal(bySearch.body.data.curves.length, 1);

    // View detail
    const viewRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.body.data.curve_id, 'CUR-001');
    assert.equal(viewRes.body.data.breed.breedName, 'Cobb 430Y Broiler Parent');

    // Attempt to mutate primary key curve_id -> 400
    const immutRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ curve_id: 'CUR-999' });
    assert.equal(immutRes.status, 400);

    // Editing curve2Id to collide with (breedA1Id, week 28) -> 409
    const collideRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve2Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ breed_master_id: breedA1Id, age_week: 28 });
    assert.equal(collideRes.status, 409);

    // Valid edit preserves curve_id and updates metrics
    const editRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        std_hdp_pct: 80.5,
        std_hatchable_egg_pct: 88.0,
        std_cum_mortality_pct: 2.0,
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.curve_id, 'CUR-001');
    assert.equal(editRes.body.data.std_hdp_pct, 80.5);

    const audits = await AuditLog.find({ company: companyAId, targetType: 'BreederBreedStandardCurve' }).lean();
    assert.ok(audits.some((a) => a.action === 'BREEDER_CURVE_CREATED'));
    assert.ok(audits.some((a) => a.action === 'BREEDER_CURVE_UPDATED'));
  });

  test('4. Multi-week bulk standard curve creation & duplicate week validation for a breed', async () => {
    // Duplicate week within the same batch -> 409 and inserts 0 rows
    const dupBatch = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves/bulk`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        rows: [
          { age_week: 29, std_hdp_pct: 82.0, std_hatchable_egg_pct: 89.0, std_cum_mortality_pct: 1.9 },
          { age_week: 29, std_hdp_pct: 83.0, std_hatchable_egg_pct: 89.5, std_cum_mortality_pct: 2.0 },
        ],
      });
    assert.equal(dupBatch.status, 409);
    assert.equal(dupBatch.body.error.code, 'DUPLICATE_BREED_AGE_WEEK');

    // Overlapping week against existing Week 28 in DB -> 409 and creates nothing
    const existingBatchConflict = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves/bulk`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        rows: [
          { age_week: 28, std_hdp_pct: 79.0, std_hatchable_egg_pct: 88.0, std_cum_mortality_pct: 1.6 },
          { age_week: 30, std_hdp_pct: 84.5, std_hatchable_egg_pct: 90.0, std_cum_mortality_pct: 2.1 },
        ],
      });
    assert.equal(existingBatchConflict.status, 409);
    assert.equal(existingBatchConflict.body.error.code, 'DUPLICATE_BREED_AGE_WEEK');

    // Valid multi-week batch -> 201 creates Week 29 & Week 30 with auto-generated CUR codes
    const validBulk = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breed-standard-curves/bulk`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        breed_master_id: breedA1Id,
        rows: [
          { age_week: 29, std_hdp_pct: 82.5, std_hatchable_egg_pct: 89.0, std_cum_mortality_pct: 1.9 },
          { age_week: 30, std_hdp_pct: 85.0, std_hatchable_egg_pct: 90.2, std_cum_mortality_pct: 2.1 },
        ],
      });
    assert.equal(validBulk.status, 201);
    assert.equal(validBulk.body.data.createdCount, 2);
    assert.equal(validBulk.body.data.curves.length, 2);
    assert.equal(validBulk.body.data.curves[0].curve_id, 'CUR-003');
    assert.equal(validBulk.body.data.curves[1].curve_id, 'CUR-004');
  });

  test('5. Delete Standard Curve enforces RBAC, blocks curve/breed with dependent records, and deletes unused curve', async () => {
    // Supervisor without breeder_masters.delete -> 403
    const deniedCurveDel = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve1Id}`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(deniedCurveDel.status, 403);

    // Grant breeder_masters.delete via a dedicated delete-authorized supervisor
    const supDelRole = await Role.create({
      name: 'Supervisor Delete',
      key: `sup_curve_del_${companyAId}`,
      code: 'SUP_DEL',
      company: companyAId,
      permissions: ['breeder_masters.read', 'breeder_masters.delete'],
      status: 'active',
    });
    const delUser = await User.create({
      name: 'Delete Supervisor',
      email: 'sup.curvedel@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supDelRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await delUser.populate('roles');
    const delToken = generateToken(delUser);

    // Deleting breedA1Id while standard curves exist -> 409 BREED_IN_USE
    const breedWithCurveRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/breeds/${breedA1Id}`)
      .set('Authorization', `Bearer ${delToken}`);
    assert.equal(breedWithCurveRes.status, 409);
    assert.equal(breedWithCurveRes.body.error.code, 'BREED_IN_USE');

    // Insert Daily Log referencing curve1Id -> deleting curve1Id must be blocked (409 CURVE_IN_USE)
    const db = mongoose.connection.db;
    await db.collection('breeder_daily_logs').insertOne({
      company: new mongoose.Types.ObjectId(companyAId),
      standardSnapshot: {
        breedId: new mongoose.Types.ObjectId(breedA1Id),
        curveId: new mongoose.Types.ObjectId(curve1Id),
      },
      curveAgeWeek: 28,
      createdAt: new Date(),
    });

    const blockedCurveRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve1Id}`)
      .set('Authorization', `Bearer ${delToken}`);
    assert.equal(blockedCurveRes.status, 409);
    assert.equal(blockedCurveRes.body.error.code, 'CURVE_IN_USE');

    // Unused curve (curve2Id) deletes cleanly -> 200 and removed from DB
    const okCurveDel = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/breed-standard-curves/${curve2Id}`)
      .set('Authorization', `Bearer ${delToken}`);
    assert.equal(okCurveDel.status, 200);
    assert.equal(
      await db.collection('breeder_breed_standard_curves').findOne({ _id: new mongoose.Types.ObjectId(curve2Id) }),
      null
    );
  });
});

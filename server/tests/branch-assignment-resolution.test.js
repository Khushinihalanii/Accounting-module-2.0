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

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_branch_assignment_resolution_test';
const TEST_PASS = 'BranchAssignPass123!';

describe('Branch Assignment, Fetching & Multi-Branch Breeder Isolation', () => {
  let superAdminToken;
  let companyAdminToken;
  let zeroAdminToken;
  let multiBranchCompanyId;
  let zeroBranchCompanyId;
  let branchNorthId;
  let branchSouthId;
  let supervisorRole;
  let staffRole;
  let breederAdminRole;

  let supervisorId;
  let restrictedSupToken;
  let defaultBranchOnlyToken;
  let roleScopedToken;
  let allScopeToken;
  let unassignedToken;

  let shedNorthId;
  let shedSouthId;
  let breedId;
  let flockNorthId;
  let flockSouthId;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();

    env.SUPER_ADMIN_EMAIL = 'admin@fids.local';
    env.SUPER_ADMIN_PASSWORD = TEST_PASS;
    await ensureDefaultRoles();
    await bootstrapSuperAdmin({
      name: 'Super Admin',
      email: 'admin@fids.local',
      password: TEST_PASS,
      setupKey: env.superAdminSetupKey,
    });

    const superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    superAdminToken = generateToken(superAdmin);

    const cMultiRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'MPWPCL Multi-Branch Poultry',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
        enabledModules: ['financial_accounting', 'breeder'],
        initialAdmin: {
          name: 'Multi Company Admin',
          email: 'compadmin.multi@mpwpcl.local',
          password: TEST_PASS,
        },
      });
    assert.equal(cMultiRes.status, 201);
    multiBranchCompanyId = cMultiRes.body.data.company._id;

    const cZeroRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Empty Branch Co',
        country: 'India',
        state: 'Gujarat',
        city: 'Anand',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
        enabledModules: ['financial_accounting', 'breeder'],
        initialAdmin: {
          name: 'Zero Company Admin',
          email: 'compadmin.zero@mpwpcl.local',
          password: TEST_PASS,
        },
      });
    assert.equal(cZeroRes.status, 201);
    zeroBranchCompanyId = cZeroRes.body.data.company._id;

    const [multiAdmin, zeroAdmin] = await Promise.all([
      User.findOne({ email: 'compadmin.multi@mpwpcl.local' }).populate('roles'),
      User.findOne({ email: 'compadmin.zero@mpwpcl.local' }).populate('roles'),
    ]);
    companyAdminToken = generateToken(multiAdmin);
    zeroAdminToken = generateToken(zeroAdmin);

    const [b1, b2] = await Promise.all([
      Branch.create({
        company: multiBranchCompanyId,
        name: 'Jamani North Farm',
        code: 'BR-NTH',
        isPrimary: true,
        status: 'active',
      }),
      Branch.create({
        company: multiBranchCompanyId,
        name: 'Jamani South Hatchery',
        code: 'BR-STH',
        isPrimary: false,
        status: 'active',
      }),
    ]);
    branchNorthId = b1._id.toString();
    branchSouthId = b2._id.toString();

    staffRole = await Role.create({
      name: 'Branch Staff',
      key: `branch_staff_${multiBranchCompanyId}`,
      code: 'BRANCH_STAFF',
      company: multiBranchCompanyId,
      permissions: [
        'companies.read',
        'branches.read',
        'ledgers.read',
        'vouchers.read',
      ],
      status: 'active',
    });

    supervisorRole = await Role.create({
      name: 'Breeder Field Supervisor',
      key: `supervisor_field_${multiBranchCompanyId}`,
      code: 'SUPERVISOR',
      company: multiBranchCompanyId,
      permissions: [
        'companies.read',
        'branches.read',
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_production.approve',
        'breeder_reports.read',
      ],
      status: 'active',
    });

    const roleScopedSupervisor = await Role.create({
      name: 'South Unit Supervisor',
      key: `supervisor_south_${multiBranchCompanyId}`,
      code: 'SUPERVISOR',
      company: multiBranchCompanyId,
      permissions: [
        'companies.read',
        'branches.read',
        'breeder_production.read',
        'breeder_reports.read',
      ],
      dataAccessScope: {
        type: 'selected_branches',
        branchIds: [b2._id],
      },
      status: 'active',
    });

    breederAdminRole = await Role.create({
      name: 'All-Branch Breeder Supervisor',
      key: `supervisor_all_${multiBranchCompanyId}`,
      code: 'SUPERVISOR',
      company: multiBranchCompanyId,
      permissions: [
        'companies.read',
        'branches.read',
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_production.approve',
        'breeder_reports.read',
      ],
      dataAccessScope: {
        type: 'all_branches',
      },
      status: 'active',
    });

    const [restrictedSup, defaultOnlyUser, southUser, allScopeUser, unassignedUser] = await Promise.all([
      User.create({
        name: 'Single-Assigned Supervisor',
        email: 'single.sup@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [supervisorRole._id],
        assignedCompanies: [multiBranchCompanyId],
        assignedBranches: [b1._id],
        defaultBranch: b1._id,
        allBranchesAccess: false,
        status: 'active',
      }),
      User.create({
        name: 'Default Branch Staff',
        email: 'defbranch@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [staffRole._id],
        assignedCompanies: [multiBranchCompanyId],
        assignedBranches: [],
        defaultBranch: b1._id,
        allBranchesAccess: false,
        status: 'active',
      }),
      User.create({
        name: 'South Unit Staff',
        email: 'southsup@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [staffRole._id],
        assignedCompanies: [multiBranchCompanyId],
        assignedBranches: [b2._id],
        dataAccessScope: 'selected_branches',
        allBranchesAccess: false,
        status: 'active',
      }),
      User.create({
        name: 'All Scope Supervisor',
        email: 'allscope@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [breederAdminRole._id],
        assignedCompanies: [multiBranchCompanyId],
        assignedBranches: [],
        dataAccessScope: 'all_branches',
        allBranchesAccess: false,
        status: 'active',
      }),
      User.create({
        name: 'Unassigned Viewer',
        email: 'unassigned.branch@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [staffRole._id],
        assignedCompanies: [multiBranchCompanyId, zeroBranchCompanyId],
        assignedBranches: [],
        defaultBranch: null,
        allBranchesAccess: false,
        status: 'active',
      }),
    ]);

    await Promise.all([
      restrictedSup.populate('roles'),
      defaultOnlyUser.populate('roles'),
      southUser.populate('roles'),
      allScopeUser.populate('roles'),
      unassignedUser.populate('roles'),
    ]);
    restrictedSupToken = generateToken(restrictedSup);
    defaultBranchOnlyToken = generateToken(defaultOnlyUser);
    roleScopedToken = generateToken(southUser);
    allScopeToken = generateToken(allScopeUser);
    unassignedToken = generateToken(unassignedUser);
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Company Admin lists existing company branches and assigns single/multiple branches to Supervisor', async () => {
    const listMulti = await request(app)
      .get(`/api/companies/${multiBranchCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(listMulti.status, 200);
    assert.equal(listMulti.body.data.branches.length, 2);
    assert.equal(listMulti.body.data.hasBranchesInCompany, true);
    assert.equal(listMulti.body.data.totalCompanyBranches, 2);

    const listZero = await request(app)
      .get(`/api/companies/${zeroBranchCompanyId}/branches`)
      .set('Authorization', `Bearer ${zeroAdminToken}`);
    assert.equal(listZero.status, 200);
    assert.equal(listZero.body.data.branches.length, 0);
    assert.equal(listZero.body.data.hasBranchesInCompany, false);

    // Company Admin creates Supervisor assigning branchNorthId + defaultBranch
    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'North Breeder Sup',
        email: 'north.sup@mpwpcl.local',
        password: TEST_PASS,
        roles: [supervisorRole._id],
        assignedCompanies: [multiBranchCompanyId],
        assignedBranches: [branchNorthId],
        defaultBranch: branchNorthId,
        allBranchesAccess: false,
      });
    assert.equal(createRes.status, 201);
    supervisorId = createRes.body.data.user._id;
    assert.equal(createRes.body.data.user.assignedBranches.length, 1);
    assert.equal(createRes.body.data.user.assignedBranches[0]._id.toString(), branchNorthId);
    assert.equal(createRes.body.data.user.defaultBranch._id.toString(), branchNorthId);

    // Updating user preserves/extends branch assignments cleanly
    const updateRes = await request(app)
      .patch(`/api/users/${supervisorId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Multi Branch Breeder Sup',
        assignedBranches: [branchNorthId, branchSouthId],
        defaultBranch: branchSouthId,
      });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.user.assignedBranches.length, 2);
    assert.equal(updateRes.body.data.user.defaultBranch._id.toString(), branchSouthId);
  });

  test('2. Supervisor automatically sees ALL units/branches of assigned company while non-Supervisor branch isolation remains strict', async () => {
    const [supBranchRes, defRes, roleRes, allRes, zeroAssignedRes] = await Promise.all([
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/branches`)
        .set('Authorization', `Bearer ${restrictedSupToken}`),
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/branches`)
        .set('Authorization', `Bearer ${defaultBranchOnlyToken}`),
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/branches`)
        .set('Authorization', `Bearer ${roleScopedToken}`),
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/branches`)
        .set('Authorization', `Bearer ${allScopeToken}`),
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/branches`)
        .set('Authorization', `Bearer ${unassignedToken}`),
    ]);

    // Supervisor even with 1 assigned branch / allBranchesAccess:false sees ALL company units/branches
    assert.equal(supBranchRes.status, 200);
    assert.equal(supBranchRes.body.data.canAccessAll, true);
    assert.equal(supBranchRes.body.data.branches.length, 2);

    assert.equal(defRes.status, 200);
    assert.equal(defRes.body.data.branches.length, 1);
    assert.equal(defRes.body.data.branches[0]._id, branchNorthId);
    assert.equal(defRes.body.data.hasBranchesInCompany, true);

    assert.equal(roleRes.status, 200);
    assert.equal(roleRes.body.data.branches.length, 1);
    assert.equal(roleRes.body.data.branches[0]._id, branchSouthId);

    assert.equal(allRes.status, 200);
    assert.equal(allRes.body.data.canAccessAll, true);
    assert.equal(allRes.body.data.branches.length, 2);

    // Unassigned staff user still receives [] while seeing that the company actually has branches
    assert.equal(zeroAssignedRes.status, 200);
    assert.equal(zeroAssignedRes.body.data.canAccessAll, false);
    assert.equal(zeroAssignedRes.body.data.branches.length, 0);
    assert.equal(zeroAssignedRes.body.data.hasBranchesInCompany, true);

    // Non-admin staff cannot bypass branch scoping merely by passing ?forAssignment=true
    const bypassTry = await request(app)
      .get(`/api/companies/${multiBranchCompanyId}/branches?forAssignment=true`)
      .set('Authorization', `Bearer ${defaultBranchOnlyToken}`);
    assert.equal(bypassTry.status, 200);
    assert.equal(bypassTry.body.data.canAccessAll, false);
    assert.equal(bypassTry.body.data.branches.length, 1);
  });

  test('3. Breeder entries, listings & consolidated reports respect selected branch_id and enforce branch permissions', async () => {
    // Seed Breed, 2 Sheds (North & South), and 2 Flocks using All-Scope Supervisor
    const breedRes = await request(app)
      .post(`/api/companies/${multiBranchCompanyId}/breeder/breeds`)
      .set('Authorization', `Bearer ${allScopeToken}`)
      .send({ breedName: 'Ross 308' });
    assert.equal(breedRes.status, 201);
    breedId = breedRes.body.data._id;

    const [sn, ss] = await Promise.all([
      request(app)
        .post(`/api/companies/${multiBranchCompanyId}/breeder/sheds`)
        .set('Authorization', `Bearer ${allScopeToken}`)
        .send({ shedName: 'North Shed', branch_id: branchNorthId, shedType: 'Deep Litter', capacityBirds: 1000 }),
      request(app)
        .post(`/api/companies/${multiBranchCompanyId}/breeder/sheds`)
        .set('Authorization', `Bearer ${allScopeToken}`)
        .send({ shedName: 'South Shed', branch_id: branchSouthId, shedType: 'Cage', capacityBirds: 1000 }),
    ]);
    assert.equal(sn.status, 201);
    assert.equal(ss.status, 201);
    shedNorthId = sn.body.data._id;
    shedSouthId = ss.body.data._id;

    const [fn, fs] = await Promise.all([
      request(app)
        .post(`/api/companies/${multiBranchCompanyId}/breeder/flocks`)
        .set('Authorization', `Bearer ${allScopeToken}`)
        .send({
          shed_id: shedNorthId,
          breed_master_id: breedId,
          housing_date: '2026-12-01',
          opening_female_count: 500,
          opening_male_count: 50,
          bird_stage: 'Layering',
        }),
      request(app)
        .post(`/api/companies/${multiBranchCompanyId}/breeder/flocks`)
        .set('Authorization', `Bearer ${allScopeToken}`)
        .send({
          shed_id: shedSouthId,
          breed_master_id: breedId,
          housing_date: '2026-12-01',
          opening_female_count: 300,
          opening_male_count: 30,
          bird_stage: 'Growing',
        }),
    ]);
    assert.equal(fn.status, 201);
    assert.equal(fs.status, 201);
    flockNorthId = fn.body.data._id;
    flockSouthId = fs.body.data._id;

    // Create & approve Daily Logs under each branch
    const dn = await request(app)
      .post(`/api/companies/${multiBranchCompanyId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${allScopeToken}`)
      .set('X-Branch-Id', branchNorthId)
      .send({
        logDate: '2026-12-15',
        shed: shedNorthId,
        flock: flockNorthId,
        birdStage: 'Layering',
        openingFemale: 500,
        openingMale: 50,
        mortalityFemale: 2,
        mortalityMale: 0,
      });
    assert.equal(dn.status, 201);
    await request(app)
      .patch(`/api/companies/${multiBranchCompanyId}/breeder/daily-logs/${dn.body.data._id}/approve`)
      .set('Authorization', `Bearer ${allScopeToken}`)
      .set('X-Branch-Id', branchNorthId);

    const ds = await request(app)
      .post(`/api/companies/${multiBranchCompanyId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${allScopeToken}`)
      .set('X-Branch-Id', branchSouthId)
      .send({
        logDate: '2026-12-15',
        shed: shedSouthId,
        flock: flockSouthId,
        birdStage: 'Growing',
        openingFemale: 300,
        openingMale: 30,
        mortalityFemale: 5,
        mortalityMale: 0,
      });
    assert.equal(ds.status, 201);
    await request(app)
      .patch(`/api/companies/${multiBranchCompanyId}/breeder/daily-logs/${ds.body.data._id}/approve`)
      .set('Authorization', `Bearer ${allScopeToken}`)
      .set('X-Branch-Id', branchSouthId);

    // North-only Branch Staff cannot access South branch validate-access (403)
    const forbiddenSouth = await request(app)
      .get(`/api/companies/${multiBranchCompanyId}/branches/${branchSouthId}/validate-access`)
      .set('Authorization', `Bearer ${defaultBranchOnlyToken}`);
    assert.equal(forbiddenSouth.status, 403);

    // Single-assigned Supervisor CAN inspect North, South, AND Consolidated Breeder Reports (200)
    const [supNorthRep, supSouthRep, supAllRep, supCrossCo] = await Promise.all([
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/breeder/reports/consolidated?date=2026-12-15`)
        .set('Authorization', `Bearer ${restrictedSupToken}`)
        .set('X-Branch-Id', branchNorthId),
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/breeder/reports/consolidated?date=2026-12-15`)
        .set('Authorization', `Bearer ${restrictedSupToken}`)
        .set('X-Branch-Id', branchSouthId),
      request(app)
        .get(`/api/companies/${multiBranchCompanyId}/breeder/reports/consolidated?date=2026-12-15`)
        .set('Authorization', `Bearer ${restrictedSupToken}`),
      request(app)
        .get(`/api/companies/${zeroBranchCompanyId}/breeder/reports/consolidated?date=2026-12-15`)
        .set('Authorization', `Bearer ${restrictedSupToken}`),
    ]);

    assert.equal(supNorthRep.status, 200);
    assert.equal(supNorthRep.body.data.sections.birdStockSummary.mortality, 2);
    assert.equal(supNorthRep.body.data.sections.birdStockSummary.layeringBirdCount, 548);

    assert.equal(supSouthRep.status, 200);
    assert.equal(supSouthRep.body.data.sections.birdStockSummary.mortality, 5);
    assert.equal(supSouthRep.body.data.sections.birdStockSummary.growingBirdCount, 325);

    assert.equal(supAllRep.status, 200);
    assert.equal(supAllRep.body.data.sections.birdStockSummary.mortality, 7);
    assert.equal(supAllRep.body.data.sections.birdStockSummary.closingBirdBalance, 873);

    // Cross-company remains strictly blocked (403)
    assert.equal(supCrossCo.status, 403);
  });
});

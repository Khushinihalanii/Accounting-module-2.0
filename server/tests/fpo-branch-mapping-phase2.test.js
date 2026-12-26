import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles, bootstrapSuperAdmin, ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Fpo from '../src/models/Fpo.js';
import FpoBranchMapping from '../src/models/FpoBranchMapping.js';
import AuditLog from '../src/models/AuditLog.js';
import { createCompanyAdminToken } from './helpers/companyAdminToken.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27018/fids_fpo_phase2_test';

describe('MPWPCL ERP – FPO Phase 2 (FPO Branch Mapping)', () => {
  let superAdminToken;
  let fpoOperatorToken;
  let companyAOfficerToken;
  let companyBOfficerToken;
  let readOnlyToken;
  let supervisorToken;

  let companyA;
  let companyB;
  let inactiveCompany;
  let branchA1;
  let branchA2;
  let branchA3;
  let branchB1;
  let inactiveBranchA;

  let fpo1;
  let fpoScopedA;
  let inactiveFpo;

  let mapping1Id;
  let mapping2Id;
  let mapping3Id;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    const saDoc = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    superAdminToken = generateToken(saDoc);

    [companyA, companyB, inactiveCompany] = await Promise.all([
      Company.create({
        name: 'FPO Mapping Co Alpha',
        code: 'FMCA',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        pinCode: '462001',
        address: '10 Alpha Street',
        email: 'alpha@fmap.in',
        mobile: '9876543210',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
      Company.create({
        name: 'FPO Mapping Co Beta',
        code: 'FMCB',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Indore',
        pinCode: '452001',
        address: '20 Beta Street',
        email: 'beta@fmap.in',
        mobile: '9876543211',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
      Company.create({
        name: 'FPO Mapping Co Inactive',
        code: 'FMCI',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Sehore',
        pinCode: '466001',
        address: '30 Inactive Street',
        email: 'inactive@fmap.in',
        mobile: '9876543212',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'archived',
      }),
    ]);

    [branchA1, branchA2, branchA3, branchB1, inactiveBranchA] = await Promise.all([
      Branch.create({ company: companyA._id, name: 'Alpha HQ Branch', code: 'BR-A1', city: 'Bhopal', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyA._id, name: 'Alpha East Branch', code: 'BR-A2', city: 'Vidisha', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyA._id, name: 'Alpha West Branch', code: 'BR-A3', city: 'Sehore', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyB._id, name: 'Beta HQ Branch', code: 'BR-B1', city: 'Indore', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyA._id, name: 'Alpha Closed Branch', code: 'BR-AX', city: 'Raisen', state: 'Madhya Pradesh', status: 'inactive' }),
    ]);

    [fpo1, fpoScopedA, inactiveFpo] = await Promise.all([
      Fpo.create({
        fpoCode: 'FPO-001',
        fpoName: 'Narmada Central FPO Ltd',
        registeredUnder: 'Producer Company (Companies Act, 2013)',
        dateOfIncorporation: new Date('2021-06-15'),
        cinOrRegNo: 'U01110MP2021PTC051001',
        faceValuePerShare: 10,
        pan: 'AAACN1001A',
        tan: 'BPLN10010A',
        registeredAddress: 'Reg Addr 1, Sehore',
        officeAddress: 'Office Addr 1, Bhopal',
        communicationAddress: 'Comm Addr 1, Bhopal',
        mobile: '9826010001',
        officialEmail: 'fpo1@mpwpcl.in',
        status: 'active',
        company: null,
      }),
      Fpo.create({
        fpoCode: 'FPO-002',
        fpoName: 'Alpha Scoped FPO Society',
        registeredUnder: 'Cooperative Societies Act',
        dateOfIncorporation: new Date('2022-04-10'),
        cinOrRegNo: 'COOP/MP/2022/2002',
        faceValuePerShare: 100,
        pan: 'AAACA2002B',
        tan: 'BPLA20020B',
        registeredAddress: 'Reg Addr 2, Bhopal',
        officeAddress: 'Office Addr 2, Bhopal',
        communicationAddress: 'Comm Addr 2, Bhopal',
        mobile: '9826020002',
        officialEmail: 'fpo2@mpwpcl.in',
        status: 'active',
        company: companyA._id,
      }),
      Fpo.create({
        fpoCode: 'FPO-003',
        fpoName: 'Inactive Archive FPO',
        registeredUnder: 'Cooperative Societies Act',
        dateOfIncorporation: new Date('2019-01-10'),
        cinOrRegNo: 'COOP/MP/2019/3003',
        faceValuePerShare: 10,
        pan: 'AAACI3003C',
        tan: 'BPLI30030C',
        registeredAddress: 'Reg Addr 3, Dewas',
        officeAddress: 'Office Addr 3, Dewas',
        communicationAddress: 'Comm Addr 3, Dewas',
        mobile: '9826030003',
        officialEmail: 'fpo3@mpwpcl.in',
        status: 'inactive',
        company: null,
      }),
    ]);

    await ensureCompanyAdminRole(companyA._id, companyA.name);
    await ensureCompanyAdminRole(companyB._id, companyB.name);

    const [officerARole, officerBRole, readOnlyRole, supervisorRole] = await Promise.all([
      Role.create({
        key: 'fbm_officer_a',
        code: 'FBM_A',
        name: 'FBM Officer Alpha',
        company: companyA._id,
        permissions: [
          'fpo.read',
          'fpo_branch_mapping.read',
          'fpo_branch_mapping.create',
          'fpo_branch_mapping.update',
          'fpo_branch_mapping.disable',
        ],
        isSystem: false,
      }),
      Role.create({
        key: 'fbm_officer_b',
        code: 'FBM_B',
        name: 'FBM Officer Beta',
        company: companyB._id,
        permissions: [
          'fpo.read',
          'fpo_branch_mapping.read',
          'fpo_branch_mapping.create',
          'fpo_branch_mapping.update',
          'fpo_branch_mapping.disable',
        ],
        isSystem: false,
      }),
      Role.create({
        key: 'fbm_viewer_a',
        code: 'FBM_VIEW',
        name: 'FBM Viewer Alpha',
        company: companyA._id,
        permissions: ['fpo_branch_mapping.read'],
        isSystem: false,
      }),
      Role.create({
        key: 'fbm_sup_block',
        code: 'SUPERVISOR',
        name: 'Supervisor',
        company: companyA._id,
        permissions: ['breeder_sheds.read', 'breeder_flocks.read'],
        isSystem: false,
      }),
    ]);

    const [userA, userB, viewerA, supA] = await Promise.all([
      User.create({
        name: 'Officer A',
        email: 'fbm.a@fmap.in',
        passwordHash: 'Password@123',
        roles: [officerARole._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
      User.create({
        name: 'Officer B',
        email: 'fbm.b@fmap.in',
        passwordHash: 'Password@123',
        roles: [officerBRole._id],
        assignedCompanies: [companyB._id],
        status: 'active',
      }),
      User.create({
        name: 'Viewer A',
        email: 'fbm.viewer@fmap.in',
        passwordHash: 'Password@123',
        roles: [readOnlyRole._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
      User.create({
        name: 'Supervisor A',
        email: 'fbm.sup@fmap.in',
        passwordHash: 'Password@123',
        roles: [supervisorRole._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
    ]);

    await Promise.all([
      userA.populate('roles'),
      userB.populate('roles'),
      viewerA.populate('roles'),
      supA.populate('roles'),
    ]);

    companyAOfficerToken = generateToken(userA);
    companyBOfficerToken = generateToken(userB);
    readOnlyToken = generateToken(viewerA);
    supervisorToken = generateToken(supA);
    fpoOperatorToken = await createCompanyAdminToken([companyA, companyB, inactiveCompany]);
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Schema indexes & RBAC registry registration preserve cardinality flexibility', async () => {
    await FpoBranchMapping.syncIndexes();
    const indexes = await FpoBranchMapping.collection.indexes();

    assert.ok(indexes.some((i) => i.key?.mapping_id === 1 && i.unique === true));
    assert.ok(
      indexes.some(
        (i) =>
          i.key?.fpo_id === 1 &&
          i.key?.branch_id === 1 &&
          i.unique === true &&
          i.partialFilterExpression?.status === 'active'
      )
    );
    assert.ok(
      indexes.some(
        (i) =>
          Object.keys(i.key || {}).length === 1 &&
          i.key?.fpo_id === 1 &&
          i.unique === true &&
          i.partialFilterExpression?.status === 'active' &&
          i.partialFilterExpression?.is_primary === true
      )
    );
    // Must NOT impose unique lock on branch_id alone (cardinality pending client confirmation)
    assert.ok(
      !indexes.some((i) => Object.keys(i.key || {}).length === 1 && i.key?.branch_id === 1 && i.unique === true)
    );

    const regRes = await request(app)
      .get(`/api/roles/permissions-registry?companyId=${companyA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(regRes.status, 200);
    assert.ok(regRes.body.data.modules.some((m) => m.id === 'fpo_branch_mapping'));
    const fpoTree = regRes.body.data.moduleTree.find((m) => m.id === 'fpo_management');
    assert.ok(fpoTree && fpoTree.submodules.some((s) => s.id === 'fpo_branch_mapping'));
  });

  test('2. Lookups return scoped active FPOs, Companies & Branches for a multi-company admin and Company Officer', async () => {
    const adminLookups = await request(app)
      .get('/api/fpo-branch-mappings/lookups')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(adminLookups.status, 200);
    assert.equal(adminLookups.body.data.fpos.length, 2); // excludes inactive FPO
    assert.equal(adminLookups.body.data.companies.length, 2); // excludes archived company
    assert.equal(adminLookups.body.data.branches.length, 4); // excludes inactive branch

    const officerALookups = await request(app)
      .get('/api/fpo-branch-mappings/lookups')
      .set('Authorization', `Bearer ${companyAOfficerToken}`);
    assert.equal(officerALookups.status, 200);
    assert.equal(officerALookups.body.data.companies.length, 1);
    assert.equal(officerALookups.body.data.companies[0]._id, companyA._id.toString());
    assert.ok(officerALookups.body.data.branches.every((b) => b.company === companyA._id.toString()));
  });

  test('3. Create first active mapping enforces Primary Branch & leaves legacy Branch.fpoId untouched', async () => {
    // Reject non-primary first mapping for active FPO
    const nonPrimaryFirst = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: false,
        effective_from: '2026-04-01',
      });
    assert.equal(nonPrimaryFirst.status, 400);
    assert.equal(nonPrimaryFirst.body.error.code, 'PRIMARY_BRANCH_REQUIRED');

    // Valid first Primary mapping
    const firstRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: true,
        effective_from: '2026-04-01',
        notes: 'Initial HQ mapping',
      });
    assert.equal(firstRes.status, 201);
    const m1 = firstRes.body.data.mapping;
    mapping1Id = m1.id;
    assert.equal(m1.mapping_id, 'FBM-001');
    assert.equal(m1.is_primary, true);
    assert.equal(m1.status, 'active');

    // Legacy Branch.fpoId MUST remain untouched
    const branchAfter = await Branch.findById(branchA1._id).lean();
    assert.equal(branchAfter.fpoId, null);

    // Secondary mapping succeeds as non-primary
    const secondRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA2._id,
        is_primary: false,
        effective_from: '2026-04-05',
      });
    assert.equal(secondRes.status, 201);
    mapping2Id = secondRes.body.data.mapping.id;
    assert.equal(secondRes.body.data.mapping.mapping_id, 'FBM-002');
    assert.equal(secondRes.body.data.mapping.is_primary, false);

    // Third mapping for concurrency test
    const thirdRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA3._id,
        is_primary: false,
        effective_from: '2026-04-10',
      });
    assert.equal(thirdRes.status, 201);
    mapping3Id = thirdRes.body.data.mapping.id;
  });

  test('4. Reject duplicate active mapping, cross-company mapping, inactive refs & bad date ranges', async () => {
    // Duplicate active pair
    const dupRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: false,
        effective_from: '2026-04-15',
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_ACTIVE_MAPPING');

    // Cross-company Branch vs Company mismatch
    const crossBranchRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchB1._id,
        is_primary: false,
        effective_from: '2026-04-15',
      });
    assert.equal(crossBranchRes.status, 400);
    assert.equal(crossBranchRes.body.error.code, 'CROSS_COMPANY_MAPPING');

    // Cross-company FPO vs Company mismatch
    const crossFpoRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpoScopedA._id,
        company_id: companyB._id,
        branch_id: branchB1._id,
        is_primary: true,
        effective_from: '2026-04-15',
      });
    assert.equal(crossFpoRes.status, 400);
    assert.equal(crossFpoRes.body.error.code, 'CROSS_COMPANY_MAPPING');

    // Inactive FPO, inactive Company, inactive Branch
    const inactFpoRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: inactiveFpo._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: true,
        effective_from: '2026-04-15',
      });
    assert.equal(inactFpoRes.status, 400);

    const inactCompRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: inactiveCompany._id,
        branch_id: branchA1._id,
        is_primary: false,
        effective_from: '2026-04-15',
      });
    assert.equal(inactCompRes.status, 400);

    const inactBranchRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: inactiveBranchA._id,
        is_primary: false,
        effective_from: '2026-04-15',
      });
    assert.equal(inactBranchRes.status, 400);

    // Invalid date range (effective_to < effective_from)
    const badDatesRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpoScopedA._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: true,
        effective_from: '2026-05-10',
        effective_to: '2026-05-01',
      });
    assert.equal(badDatesRes.status, 400);
    assert.equal(badDatesRes.body.error.code, 'INVALID_DATE_RANGE');
  });

  test('5. Edit mapping updates mutable fields & enforces immutable identity fields', async () => {
    const immutableRes = await request(app)
      .patch(`/api/fpo-branch-mappings/${mapping2Id}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ branch_id: branchA3._id });
    assert.equal(immutableRes.status, 400);
    assert.equal(immutableRes.body.error.code, 'IMMUTABLE_FIELD');

    const updateRes = await request(app)
      .patch(`/api/fpo-branch-mappings/${mapping2Id}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        effective_from: '2026-04-06',
        effective_to: '2027-03-31',
        notes: 'Updated secondary schedule',
      });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.mapping.notes, 'Updated secondary schedule');
    assert.equal(updateRes.body.data.mapping.mapping_id, 'FBM-002');
  });

  test('6. Concurrency-safe Primary Branch replacement & guarded Primary deactivation preserve invariant & history', async () => {
    // Concurrent promotion requests for mapping2 and mapping3
    const [r2, r3] = await Promise.all([
      request(app)
        .patch(`/api/fpo-branch-mappings/${mapping2Id}/set-primary`)
        .set('Authorization', `Bearer ${fpoOperatorToken}`),
      request(app)
        .patch(`/api/fpo-branch-mappings/${mapping3Id}/set-primary`)
        .set('Authorization', `Bearer ${fpoOperatorToken}`),
    ]);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 200);

    // Strictly ONE active Primary Branch must exist for fpo1
    const activePrimaries = await FpoBranchMapping.find({
      fpo_id: fpo1._id,
      status: 'active',
      is_primary: true,
    }).lean();
    assert.equal(activePrimaries.length, 1);
    const currentPrimaryId = activePrimaries[0]._id.toString();

    // Disabling current Primary WITHOUT replacement MUST be blocked (409)
    const blockedDisable = await request(app)
      .patch(`/api/fpo-branch-mappings/${currentPrimaryId}/disable`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({});
    assert.equal(blockedDisable.status, 409);
    assert.equal(blockedDisable.body.error.code, 'PRIMARY_BRANCH_REPLACEMENT_REQUIRED');

    // Disabling current Primary WITH valid replacement atomically swaps & disables
    const disableWithSwap = await request(app)
      .patch(`/api/fpo-branch-mappings/${currentPrimaryId}/disable`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ replacementMappingId: mapping1Id });
    assert.equal(disableWithSwap.status, 200);
    assert.equal(disableWithSwap.body.data.mapping.status, 'inactive');
    assert.equal(disableWithSwap.body.data.mapping.is_primary, false);

    const primaryAfterSwap = await FpoBranchMapping.find({
      fpo_id: fpo1._id,
      status: 'active',
      is_primary: true,
    }).lean();
    assert.equal(primaryAfterSwap.length, 1);
    assert.equal(primaryAfterSwap[0]._id.toString(), mapping1Id);

    // Re-mapping a previously disabled branch succeeds while preserving old inactive record
    const disabledDoc = await FpoBranchMapping.findById(currentPrimaryId).lean();
    const remapRes = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: disabledDoc.branch_id,
        is_primary: false,
        effective_from: '2026-06-01',
      });
    assert.equal(remapRes.status, 201);
    assert.notEqual(remapRes.body.data.mapping.id, currentPrimaryId);

    // History returns active + inactive records & AuditLog entries
    const histRes = await request(app)
      .get(`/api/fpo-branch-mappings/history?fpoId=${fpo1._id}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(histRes.status, 200);
    assert.ok(histRes.body.data.history.some((h) => h.status === 'inactive'));
    assert.ok(histRes.body.data.history.some((h) => h.status === 'active'));
    assert.ok(histRes.body.data.auditLogs.some((a) => a.action === 'FPO_PRIMARY_BRANCH_CHANGED'));
    assert.ok(histRes.body.data.auditLogs.some((a) => a.action === 'FPO_BRANCH_MAPPING_DISABLED'));
  });

  test('7. RBAC, Cross-Company Access, Supervisor Exclusion & Shared Branch Flexibility', async () => {
    // 401 unauthenticated
    const unauth = await request(app).get('/api/fpo-branch-mappings');
    assert.equal(unauth.status, 401);

    // 403 Super Admin: FPO mapping is an operational module
    const superRes = await request(app).get('/api/fpo-branch-mappings').set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(superRes.status, 403);

    // 403 Supervisor context
    const supRes = await request(app)
      .get('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(supRes.status, 403);

    // Read-only user can list/view/history but cannot create/update/set-primary/disable
    const roList = await request(app)
      .get('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${readOnlyToken}`);
    assert.equal(roList.status, 200);

    const roCreate = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({});
    assert.equal(roCreate.status, 403);

    const roPatch = await request(app)
      .patch(`/api/fpo-branch-mappings/${mapping1Id}`)
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({ notes: 'blocked' });
    assert.equal(roPatch.status, 403);

    const roPrimary = await request(app)
      .patch(`/api/fpo-branch-mappings/${mapping1Id}/set-primary`)
      .set('Authorization', `Bearer ${readOnlyToken}`);
    assert.equal(roPrimary.status, 403);

    const roDisable = await request(app)
      .patch(`/api/fpo-branch-mappings/${mapping1Id}/disable`)
      .set('Authorization', `Bearer ${readOnlyToken}`);
    assert.equal(roDisable.status, 403);

    // Company B Officer CANNOT read, edit, or disable Company A mappings
    const crossRead = await request(app)
      .get(`/api/fpo-branch-mappings/${mapping1Id}`)
      .set('Authorization', `Bearer ${companyBOfficerToken}`);
    assert.equal(crossRead.status, 403);

    const crossCreate = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${companyBOfficerToken}`)
      .send({
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: false,
        effective_from: '2026-04-01',
      });
    assert.equal(crossCreate.status, 403);

    // Company A Officer CAN map FPO-002 to Company A branchA1 (same branch also mapped to FPO-001; cardinality unrestricted)
    const officerACreate = await request(app)
      .post('/api/fpo-branch-mappings')
      .set('Authorization', `Bearer ${companyAOfficerToken}`)
      .send({
        fpo_id: fpoScopedA._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: true,
        effective_from: '2026-04-01',
      });
    assert.equal(officerACreate.status, 201);

    // AuditLog persisted properly
    const auditCount = await AuditLog.countDocuments({
      action: { $in: ['FPO_BRANCH_MAPPED', 'FPO_BRANCH_MAPPING_UPDATED', 'FPO_BRANCH_MAPPING_DISABLED', 'FPO_PRIMARY_BRANCH_CHANGED'] },
    });
    assert.ok(auditCount >= 5);
  });
});

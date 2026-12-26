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
import Village from '../src/models/Village.js';
import VillageMappingHistory from '../src/models/VillageMappingHistory.js';
import AuditLog from '../src/models/AuditLog.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27019/fids_fpo_phase3_test';

describe('MPWPCL ERP – FPO Phase 3 (Village Mapping)', () => {
  let superAdminToken;
  let companyAdminAToken;
  let companyAdminBToken;
  let supervisorToken;

  let companyA;
  let companyB;
  let branchA1;
  let branchA2;
  let branchB1;
  let inactiveBranchA;

  let fpo1;
  let fpo2;
  let inactiveFpo;
  let mappingFpo1A1;
  let mappingFpo1A2;

  let createdVillage1Id;
  let createdVillage1Code;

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

    [companyA, companyB] = await Promise.all([
      Company.create({
        name: 'Village Test Co Alpha',
        code: 'VTCA',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        pinCode: '462001',
        address: '10 Alpha Road',
        email: 'alpha@vtca.in',
        mobile: '9876543210',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
      Company.create({
        name: 'Village Test Co Beta',
        code: 'VTCB',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Indore',
        pinCode: '452001',
        address: '20 Beta Road',
        email: 'beta@vtcb.in',
        mobile: '9876543211',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
    ]);

    [branchA1, branchA2, branchB1, inactiveBranchA] = await Promise.all([
      Branch.create({ company: companyA._id, name: 'Sehore HQ', code: 'BR-SEH', city: 'Sehore', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyA._id, name: 'Ashta Branch', code: 'BR-ASH', city: 'Ashta', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyB._id, name: 'Indore Branch', code: 'BR-IND', city: 'Indore', state: 'Madhya Pradesh', status: 'active' }),
      Branch.create({ company: companyA._id, name: 'Closed Branch', code: 'BR-CLS', city: 'Bhopal', state: 'Madhya Pradesh', status: 'inactive' }),
    ]);

    [fpo1, fpo2, inactiveFpo] = await Promise.all([
      Fpo.create({
        fpoCode: 'FPO-001',
        fpoName: 'Narmada Producer FPO',
        registeredUnder: 'Producer Company (Companies Act, 2013)',
        dateOfIncorporation: new Date('2021-06-15'),
        cinOrRegNo: 'U01110MP2021PTC051101',
        faceValuePerShare: 10,
        pan: 'AAACV1001A',
        tan: 'BPLV10010A',
        registeredAddress: 'Reg Addr 1',
        officeAddress: 'Office Addr 1',
        communicationAddress: 'Comm Addr 1',
        mobile: '9826011001',
        officialEmail: 'fpo1@viltest.in',
        status: 'active',
        company: companyA._id,
      }),
      Fpo.create({
        fpoCode: 'FPO-002',
        fpoName: 'Malwa Producer FPO',
        registeredUnder: 'Cooperative Societies Act',
        dateOfIncorporation: new Date('2022-03-10'),
        cinOrRegNo: 'COOP/MP/2022/9002',
        faceValuePerShare: 100,
        pan: 'AAACM2002B',
        tan: 'BPLM20020B',
        registeredAddress: 'Reg Addr 2',
        officeAddress: 'Office Addr 2',
        communicationAddress: 'Comm Addr 2',
        mobile: '9826011002',
        officialEmail: 'fpo2@viltest.in',
        status: 'active',
        company: companyA._id,
      }),
      Fpo.create({
        fpoCode: 'FPO-003',
        fpoName: 'Inactive Old FPO',
        registeredUnder: 'Cooperative Societies Act',
        dateOfIncorporation: new Date('2019-01-01'),
        cinOrRegNo: 'COOP/MP/2019/9003',
        faceValuePerShare: 10,
        pan: 'AAACI3003C',
        tan: 'BPLI30030C',
        registeredAddress: 'Reg Addr 3',
        officeAddress: 'Office Addr 3',
        communicationAddress: 'Comm Addr 3',
        mobile: '9826011003',
        officialEmail: 'fpo3@viltest.in',
        status: 'inactive',
        company: companyA._id,
      }),
    ]);

    // Active FPO–Branch mappings (Phase 2)
    [mappingFpo1A1, mappingFpo1A2] = await Promise.all([
      FpoBranchMapping.create({
        mapping_id: 'FBM-001',
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: true,
        status: 'active',
        effective_from: new Date('2026-04-01'),
      }),
      FpoBranchMapping.create({
        mapping_id: 'FBM-002',
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchA2._id,
        is_primary: false,
        status: 'active',
        effective_from: new Date('2026-04-01'),
      }),
      FpoBranchMapping.create({
        mapping_id: 'FBM-003',
        fpo_id: fpo2._id,
        company_id: companyA._id,
        branch_id: branchA1._id,
        is_primary: true,
        status: 'active',
        effective_from: new Date('2026-04-01'),
      }),
    ]);

    const compAdminRoleA = await ensureCompanyAdminRole(companyA._id, companyA.name);
    const compAdminRoleB = await ensureCompanyAdminRole(companyB._id, companyB.name);
    const supRole = await Role.create({
      key: 'vil_sup_block',
      code: 'SUPERVISOR',
      name: 'Supervisor',
      company: companyA._id,
      permissions: ['breeder_sheds.read'],
      isSystem: false,
    });

    const [compAdminA, compAdminB, supUser] = await Promise.all([
      User.create({
        name: 'Company Admin A',
        email: 'admin.a@vtca.in',
        passwordHash: 'Password@123',
        roles: [compAdminRoleA._id],
        assignedCompanies: [companyA._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Company Admin B',
        email: 'admin.b@vtcb.in',
        passwordHash: 'Password@123',
        roles: [compAdminRoleB._id],
        assignedCompanies: [companyB._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Breeder Supervisor',
        email: 'sup@vtca.in',
        passwordHash: 'Password@123',
        roles: [supRole._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
    ]);

    await Promise.all([compAdminA, compAdminB, supUser].map((user) => user.populate('roles')));
    companyAdminAToken = generateToken(compAdminA);
    companyAdminBToken = generateToken(compAdminB);
    supervisorToken = generateToken(supUser);
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. DB indexes, RBAC registration & access for Company Admin only', async () => {
    await Village.syncIndexes();
    const indexes = await Village.collection.indexes();
    assert.ok(indexes.some((i) => i.key?.village_id === 1 && i.unique === true));
    assert.ok(indexes.some((i) => i.key?.village_code === 1 && i.unique === true));
    assert.ok(
      indexes.some(
        (i) =>
          i.name === 'uniq_village_geo_fpo' &&
          i.unique === true &&
          i.key?.fpo_id === 1 &&
          i.key?.normalized_village_name === 1
      )
    );

    const saReg = await request(app)
      .get(`/api/roles/permissions-registry?companyId=${companyA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saReg.status, 200);
    assert.ok(saReg.body.data.modules.some((m) => m.id === 'village'));

    const saVillagesRes = await request(app)
      .get('/api/villages')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saVillagesRes.status, 403);

    // Company Admin holds village.* by default; other roles do not
    const adminVillagesRes = await request(app)
      .get('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(adminVillagesRes.status, 200);

    const supVillagesRes = await request(app)
      .get('/api/villages')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(supVillagesRes.status, 403);

    const unauthRes = await request(app).get('/api/villages');
    assert.equal(unauthRes.status, 401);
  });

  test('2. Create Village with auto VIL-001 code, optional LGD code & same village allowed under different FPO', async () => {
    const nextCodeRes = await request(app)
      .get('/api/villages/next-code')
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(nextCodeRes.status, 200);
    assert.equal(nextCodeRes.body.data.nextCode, 'VIL-001');

    const createRes = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        village_name: 'Kolar Kalan',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        tehsil: 'Sehore',
        pincode: '466001',
        lgd_village_code: '482105',
        fpo_id: fpo1._id,
        branch_id: branchA1._id,
      });
    assert.equal(createRes.status, 201);
    const v1 = createRes.body.data.village;
    createdVillage1Id = v1.id;
    createdVillage1Code = v1.village_code;
    assert.equal(v1.village_id, 'VIL-001');
    assert.equal(v1.village_code, 'VIL-001');
    assert.equal(v1.lgd_village_code, '482105');

    // Duplicate within SAME FPO + State + District + Tehsil + Normalized Name -> 409
    const dupSameFpo = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        village_name: '  kolar   kalan ',
        state: 'madhya pradesh',
        district: 'SEHORE',
        tehsil: 'sehore',
        pincode: '466001',
        fpo_id: fpo1._id,
        branch_id: branchA2._id,
      });
    assert.equal(dupSameFpo.status, 409);
    assert.equal(dupSameFpo.body.error.code, 'DUPLICATE_VILLAGE');

    // Same geographical village under DIFFERENT FPO -> ALLOWED (approved rule)
    const sameGeoDiffFpo = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        village_name: 'Kolar Kalan',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        tehsil: 'Sehore',
        pincode: '466001',
        fpo_id: fpo2._id,
        branch_id: branchA1._id,
      });
    assert.equal(sameGeoDiffFpo.status, 201);
    assert.equal(sameGeoDiffFpo.body.data.village.village_code, 'VIL-002');
  });

  test('3. Reject invalid FPO, invalid Branch, unmapped pair, cross-company, inactive refs & bad PIN', async () => {
    const base = {
      village_name: 'Test Gram',
      state: 'Madhya Pradesh',
      district: 'Sehore',
      tehsil: 'Ashta',
      pincode: '466116',
      fpo_id: fpo1._id,
      branch_id: branchA1._id,
    };

    // Bad PIN
    const badPin = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ ...base, pincode: '012345' });
    assert.equal(badPin.status, 400);

    // Invalid FPO
    const badFpo = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ ...base, fpo_id: new mongoose.Types.ObjectId() });
    assert.equal(badFpo.status, 404);

    // Inactive FPO
    const inactFpo = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ ...base, fpo_id: inactiveFpo._id });
    assert.equal(inactFpo.status, 400);

    // Inactive Branch
    const inactBranch = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ ...base, branch_id: inactiveBranchA._id });
    assert.equal(inactBranch.status, 400);

    // Cross-company Branch
    const crossComp = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ ...base, branch_id: branchB1._id });
    assert.equal(crossComp.status, 400);
    assert.equal(crossComp.body.error.code, 'CROSS_COMPANY_MAPPING');

    // Unmapped (fpo2, branchA2) active branch but NOT mapped in FpoBranchMapping
    const unmappedPair = await request(app)
      .post('/api/villages')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ ...base, fpo_id: fpo2._id, branch_id: branchA2._id });
    assert.equal(unmappedPair.status, 400);
    assert.equal(unmappedPair.body.error.code, 'UNMAPPED_FPO_BRANCH');
  });

  test('4. Branch Reassignment Warning Policy blocks disabling FPO Branch Mapping while active villages exist', async () => {
    const blockedDisable = await request(app)
      .patch(`/api/fpo-branch-mappings/${mappingFpo1A1._id}/disable`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ replacementMappingId: mappingFpo1A2._id });
    assert.equal(blockedDisable.status, 409);
    assert.equal(blockedDisable.body.error.code, 'ACTIVE_VILLAGES_LINKED');
    assert.equal(blockedDisable.body.error.details.linkedActiveVillagesCount, 1);

    // Confirm village was NOT deleted or reassigned automatically
    const villageStill = await Village.findById(createdVillage1Id).lean();
    assert.equal(String(villageStill.branch_id), String(branchA1._id));
  });

  test('5. Edit Village, immutable codes, Reassignment history & soft Activate/Deactivate', async () => {
    const immutRes = await request(app)
      .patch(`/api/villages/${createdVillage1Id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ village_code: 'VIL-999' });
    assert.equal(immutRes.status, 400);

    // Reassign village from branchA1 to branchA2
    const reassignRes = await request(app)
      .patch(`/api/villages/${createdVillage1Id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        branch_id: branchA2._id,
        remarks: 'Transferred operational coverage to Ashta branch',
      });
    assert.equal(reassignRes.status, 200);
    assert.equal(reassignRes.body.data.village.village_code, createdVillage1Code);
    assert.equal(String(reassignRes.body.data.village.branch_id), String(branchA2._id));

    // Deactivate & Reactivate
    const deactRes = await request(app)
      .patch(`/api/villages/${createdVillage1Id}/status`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ status: 'inactive' });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.data.village.status, 'inactive');

    const reactRes = await request(app)
      .patch(`/api/villages/${createdVillage1Id}/status`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ status: 'active' });
    assert.equal(reactRes.status, 200);
    assert.equal(reactRes.body.data.village.status, 'active');

    const histRes = await request(app)
      .get(`/api/villages/${createdVillage1Id}/history`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(histRes.status, 200);
    assert.ok(histRes.body.data.history.some((h) => h.action === 'ASSIGNED'));
    assert.ok(histRes.body.data.history.some((h) => h.action === 'REASSIGNED'));
    assert.ok(histRes.body.data.history.some((h) => h.action === 'DEACTIVATED'));
    assert.ok(histRes.body.data.history.some((h) => h.action === 'ACTIVATED'));
    assert.ok(histRes.body.data.auditLogs.some((a) => a.action === 'VILLAGE_MAPPING_CHANGED'));
  });

  test('6. Excel/CSV Migration Readiness – validate preview, duplicate/error detection & safe bulk commit', async () => {
    const sampleRows = [
      {
        rowNumber: 2,
        village_name: 'Bilkisganj',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        tehsil: 'Sehore',
        pincode: '466111',
        lgd_village_code: '482201',
        fpo_code: 'FPO-001',
        branch_code: 'BR-ASH',
      },
      {
        rowNumber: 3,
        village_name: 'Kolar Kalan', // duplicate of DB village under FPO-001
        state: 'Madhya Pradesh',
        district: 'Sehore',
        tehsil: 'Sehore',
        pincode: '466001',
        fpo_code: 'FPO-001',
        branch_code: 'BR-ASH',
      },
      {
        rowNumber: 4,
        village_name: 'Bilkisganj', // duplicate inside file
        state: 'Madhya Pradesh',
        district: 'Sehore',
        tehsil: 'Sehore',
        pincode: '466111',
        fpo_code: 'FPO-001',
        branch_code: 'BR-ASH',
      },
      {
        rowNumber: 5,
        village_name: 'BadPin Gram',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        tehsil: 'Sehore',
        pincode: '999', // invalid PIN
        fpo_code: 'FPO-001',
        branch_code: 'BR-ASH',
      },
    ];

    const previewRes = await request(app)
      .post('/api/villages/import/validate')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ rows: sampleRows });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.summary.totalRows, 4);
    assert.equal(previewRes.body.data.summary.validCount, 1);
    assert.equal(previewRes.body.data.summary.invalidCount, 3);
    assert.equal(previewRes.body.data.summary.duplicateCount, 2);

    const commitRes = await request(app)
      .post('/api/villages/import/commit')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ rows: sampleRows });
    assert.equal(commitRes.status, 201);
    assert.equal(commitRes.body.data.summary.importedCount, 1);
    assert.equal(commitRes.body.data.summary.skippedInvalidCount, 3);
    assert.equal(commitRes.body.data.imported[0].village_code, 'VIL-003');

    const histCount = await VillageMappingHistory.countDocuments({ village_id: 'VIL-003' });
    assert.equal(histCount, 1);

    const bulkAudit = await AuditLog.findOne({ action: 'VILLAGE_BULK_IMPORTED' }).lean();
    assert.ok(bulkAudit);
  });

  test('7. A Company Admin cannot see, change or import into another company', async () => {
    const asB = (method, url) => request(app)[method](url).set('Authorization', `Bearer ${companyAdminBToken}`);
    const list = await asB('get', '/api/villages');
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.data.villages, []);
    assert.equal(list.body.data.summary.totalCount, 0);

    const lookups = await asB('get', '/api/villages/lookups');
    assert.equal(lookups.status, 200);
    assert.deepEqual(lookups.body.data, { fpos: [], mappedBranchesByFpo: {}, states: [] });

    const url = `/api/villages/${createdVillage1Id}`;
    const before = await Village.findById(createdVillage1Id).lean();
    assert.equal((await asB('get', url)).status, 403);
    assert.equal((await asB('get', `${url}/history`)).status, 403);
    assert.equal((await asB('patch', url).send({ village_name: 'Taken Over' })).status, 403);
    assert.equal((await asB('patch', `${url}/status`).send({ status: 'inactive' })).status, 403);
    const geo = { village_name: 'Foreign Gram', state: 'Madhya Pradesh', district: 'Sehore', tehsil: 'Sehore', pincode: '466001' };
    const created = await asB('post', '/api/villages').send({ ...geo, fpo_id: fpo1._id, branch_id: branchA1._id });
    assert.equal(created.status, 403);

    const rows = [{ rowNumber: 2, ...geo, fpo_code: 'FPO-001', branch_code: 'BR-SEH' }];
    const preview = await asB('post', '/api/villages/import/validate').send({ rows });
    assert.equal(preview.body.data.summary.validCount, 0);
    assert.match(preview.body.data.errors[0].messages.join(' '), /Active FPO not found.*Active Branch not found/);
    assert.equal((await asB('post', '/api/villages/import/commit').send({ rows })).status, 400);

    assert.deepEqual(await Village.findById(createdVillage1Id).lean(), before);
    assert.equal(await Village.countDocuments({ village_name: 'Foreign Gram' }), 0);
  });

  test('8. Import uses the own branch when two companies share an FPO and a branch code', async () => {
    const source = await Fpo.findById(fpo1._id).lean();
    const { _id, createdAt, updatedAt, ...copy } = source;
    const shared = await Fpo.create({
      ...copy, fpoCode: 'FPO-050', fpoName: 'Shared FPO', cinOrRegNo: 'COOP/MP/2024/5050', pan: 'AAACS5050D',
      tan: 'BPLS50500D', mobile: '9826015050', officialEmail: 'shared@viltest.in', company: null,
    });
    const branches = [];
    for (const [i, company] of [companyA, companyB].entries()) {
      const branch = await Branch.create({ company: company._id, name: `Head Office ${i}`, code: 'HO', city: 'Bhopal', state: 'Madhya Pradesh', status: 'active' });
      await FpoBranchMapping.create({
        mapping_id: `FBM-05${i}`, fpo_id: shared._id, company_id: company._id, branch_id: branch._id,
        is_primary: i === 0, status: 'active', effective_from: new Date('2026-04-01'),
      });
      branches.push(branch);
    }
    for (const [i, token] of [companyAdminAToken, companyAdminBToken].entries()) {
      const res = await request(app)
        .post('/api/villages/import/commit')
        .set('Authorization', `Bearer ${token}`)
        .send({ rows: [{ rowNumber: 2, village_name: `Shared Gram ${i}`, state: 'Madhya Pradesh', district: 'Sehore', tehsil: 'Sehore', pincode: '466001', fpo_code: 'FPO-050', branch_code: 'HO' }] });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      const saved = await Village.findOne({ village_name: `Shared Gram ${i}` }).lean();
      assert.equal(String(saved.branch_id), String(branches[i]._id));
      const company = [companyA, companyB][i];
      assert.equal(String(saved.company_id), String(company._id));
      assert.ok(await AuditLog.exists({ action: 'VILLAGE_BULK_IMPORTED', company: company._id }));
    }
  });
});

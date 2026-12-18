import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Employee from '../src/models/Employee.js';
import EmployeeFinancialProfile from '../src/models/EmployeeFinancialProfile.js';
import MasterSequence from '../src/models/MasterSequence.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { ensureDefaultRoles, ensureCompanyAdminRole } from '../src/services/bootstrapService.js';

describe('Employee & Financial Profile Automatic Code Generation + Company Context', () => {
  const ts = Date.now();
  let companyA;
  let companyB;
  let branchA;
  let companyAdminA;
  let companyAdminB;
  let tokenA;
  let tokenB;

  before(async () => {
    const isolatedUri = env.mongodbUri
      ? env.mongodbUri.replace(/(\/[^/?]+)(\?|$)/, '/fids_accounting_erp_test$2')
      : undefined;
    if (mongoose.connection.readyState !== 1) {
      await connectDB(isolatedUri);
    }
    await ensureDefaultRoles();

    companyA = await Company.create({
      name: `EMP Code Co A ${ts}`,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    companyB = await Company.create({
      name: `EMP Code Co B ${ts}`,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    branchA = await Branch.create({
      company: companyA._id,
      name: 'Bhopal Head Office',
      code: 'BHO',
      status: 'active',
    });

    const roleA = await ensureCompanyAdminRole(companyA._id, companyA.name);
    const roleB = await ensureCompanyAdminRole(companyB._id, companyB.name);

    const passwordHash = '$2a$04$mockhashvaluefortests0000000000000000000000000000000';
    companyAdminA = await User.create({
      name: 'Co A Admin',
      email: `emp_co_a_${ts}@fids.local`,
      passwordHash,
      roles: [roleA._id],
      assignedCompanies: [companyA._id],
      allBranchesAccess: true,
      status: 'active',
    });
    companyAdminB = await User.create({
      name: 'Co B Admin',
      email: `emp_co_b_${ts}@fids.local`,
      passwordHash,
      roles: [roleB._id],
      assignedCompanies: [companyB._id],
      allBranchesAccess: true,
      status: 'active',
    });

    tokenA = generateToken(await User.findById(companyAdminA._id).populate('roles'));
    tokenB = generateToken(await User.findById(companyAdminB._id).populate('roles'));
  });

  after(async () => {
    const companyIds = [companyA?._id, companyB?._id].filter(Boolean);
    const userIds = [companyAdminA?._id, companyAdminB?._id].filter(Boolean);
    if (companyIds.length > 0) {
      await Promise.all([
        EmployeeFinancialProfile.deleteMany({ companyId: { $in: companyIds } }),
        Employee.deleteMany({ companyId: { $in: companyIds } }),
        MasterSequence.deleteMany({ companyId: { $in: companyIds } }),
        Branch.deleteMany({ company: { $in: companyIds } }),
        Role.deleteMany({ company: { $in: companyIds } }),
        Company.deleteMany({ _id: { $in: companyIds } }),
      ]);
    }
    if (userIds.length > 0) {
      await User.deleteMany({ _id: { $in: userIds } });
    }
    await disconnectDB();
  });

  test('1. Rejects missing/undefined Company ID cleanly and previews next employee code with valid Company ID', async () => {
    const missingRes = await request(app)
      .post('/api/companies/undefined/employees')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Test Missing Company' });
    assert.equal(missingRes.status, 400);
    assert.match(missingRes.body.error.message, /Company ID is required/i);

    const previewOrg = await request(app)
      .get(`/api/companies/${companyA._id}/employees/next-code`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(previewOrg.status, 200);
    assert.equal(previewOrg.body.data.nextCode, 'EMP-001');

    const previewBranch = await request(app)
      .get(`/api/companies/${companyA._id}/employees/next-code?branchId=${branchA._id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(previewBranch.status, 200);
    assert.equal(previewBranch.body.data.nextCode, 'BHO-EMP-001');
  });

  test('2. Sequentially generates company-scoped employee codes, ignores manual overrides, and persists across refreshes', async () => {
    const create1 = await request(app)
      .post(`/api/companies/${companyA._id}/employees`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        fullName: 'Aarav Sharma',
        employeeCode: 'MANUAL999',
        designation: 'Accountant',
      });
    assert.equal(create1.status, 201);
    const emp1 = create1.body.data;
    assert.equal(emp1.employeeCode, 'EMP-001');

    // Simulating page refresh: preview does not reset and shows next sequential code
    const afterRefreshPreview = await request(app)
      .get(`/api/companies/${companyA._id}/employees/next-code`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(afterRefreshPreview.status, 200);
    assert.equal(afterRefreshPreview.body.data.nextCode, 'EMP-002');

    // Company B maintains its own isolated sequence starting at EMP-001
    const previewB = await request(app)
      .get(`/api/companies/${companyB._id}/employees/next-code`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(previewB.status, 200);
    assert.equal(previewB.body.data.nextCode, 'EMP-001');

    const createB1 = await request(app)
      .post(`/api/companies/${companyB._id}/employees`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ fullName: 'Vikram Mehta', designation: 'Manager' });
    assert.equal(createB1.status, 201);
    assert.equal(createB1.body.data.employeeCode, 'EMP-001');

    // Updating employee preserves employeeCode and blocks manual changes
    const badUpdate = await request(app)
      .put(`/api/companies/${companyA._id}/employees/${emp1._id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Aarav Sharma Updated', employeeCode: 'EMP-999' });
    assert.notEqual(badUpdate.status, 200);

    const okUpdate = await request(app)
      .put(`/api/companies/${companyA._id}/employees/${emp1._id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Aarav Sharma Updated' });
    assert.equal(okUpdate.status, 200);
    assert.equal(okUpdate.body.data.employeeCode, 'EMP-001');
  });

  test('3. Simultaneous employee creation allocates distinct sequential codes without duplicates, and list returns stats/departments', async () => {
    const creates = await Promise.all([
      request(app).post(`/api/companies/${companyA._id}/employees`).set('Authorization', `Bearer ${tokenA}`).send({ fullName: 'Staff One', department: 'Accounts' }),
      request(app).post(`/api/companies/${companyA._id}/employees`).set('Authorization', `Bearer ${tokenA}`).send({ fullName: 'Staff Two', department: 'HR' }),
      request(app).post(`/api/companies/${companyA._id}/employees`).set('Authorization', `Bearer ${tokenA}`).send({ fullName: 'Staff Three', department: 'Operations' }),
      request(app).post(`/api/companies/${companyA._id}/employees`).set('Authorization', `Bearer ${tokenA}`).send({ fullName: 'Staff Four', department: 'Finance' }),
      request(app).post(`/api/companies/${companyA._id}/employees`).set('Authorization', `Bearer ${tokenA}`).send({ fullName: 'Staff Five', department: 'IT' }),
    ]);

    creates.forEach((res) => assert.equal(res.status, 201));
    const codes = creates.map((r) => r.body.data.employeeCode).sort();
    assert.deepEqual(codes, ['EMP-002', 'EMP-003', 'EMP-004', 'EMP-005', 'EMP-006']);

    const listRes = await request(app)
      .get(`/api/companies/${companyA._id}/employees`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(listRes.status, 200);
    assert.equal(Array.isArray(listRes.body.data.employees), true);
    assert.equal(listRes.body.data.employees.length, 6);
    assert.equal(listRes.body.data.stats.total, 6);
    assert.ok(Array.isArray(listRes.body.data.departments));
  });

  test('4. Financial Profile next-code previews EMP-FIN-0001 non-destructively across refreshes & per company', async () => {
    // Repeated preview calls / page refreshes must NOT increment sequence
    for (let i = 0; i < 3; i++) {
      const pRes = await request(app)
        .get(`/api/companies/${companyA._id}/employee-financial-profiles/next-code`)
        .set('Authorization', `Bearer ${tokenA}`);
      assert.equal(pRes.status, 200);
      assert.equal(pRes.body.data.nextCode, 'EMP-FIN-0001');
    }

    const pResB = await request(app)
      .get(`/api/companies/${companyB._id}/employee-financial-profiles/next-code`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(pResB.status, 200);
    assert.equal(pResB.body.data.nextCode, 'EMP-FIN-0001');
  });

  test('5. Creating Financial Profile enforces EMP-FIN-0001..N, prevents duplicate active profiles, keeps codes immutable & preserves legacy codes', async () => {
    const empListA = await Employee.find({ companyId: companyA._id }).sort({ employeeCode: 1 }).lean();
    const empListB = await Employee.find({ companyId: companyB._id }).lean();
    assert.ok(empListA.length >= 6);
    assert.ok(empListB.length >= 1);

    // Seed a legacy EFP-0001 record on an inactive profile for verification that existing records aren't touched
    const legacyProfile = await EmployeeFinancialProfile.create({
      companyId: companyA._id,
      employeeId: empListA[5]._id,
      profileCode: 'EFP-0001',
      basicSalary: 15000,
      grossSalary: 15000,
      netSalary: 15000,
      status: 'Inactive',
    });

    // Create active profile in Company A (spoofing profileCode must be ignored in favor of backend EMP-FIN-0001)
    const fp1Res = await request(app)
      .post(`/api/companies/${companyA._id}/employee-financial-profiles`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        employeeId: empListA[0]._id,
        profileCode: 'HACK-9999',
        basicSalary: 35000,
        hra: 10000,
        paymentMode: 'Bank Transfer',
      });
    assert.equal(fp1Res.status, 201);
    const fp1 = fp1Res.body.data;
    assert.equal(fp1.profileCode, 'EMP-FIN-0001');

    // Duplicate active profile for the same employee MUST fail cleanly
    const dupEmpRes = await request(app)
      .post(`/api/companies/${companyA._id}/employee-financial-profiles`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        employeeId: empListA[0]._id,
        basicSalary: 40000,
      });
    assert.equal(dupEmpRes.status, 400);
    assert.match(dupEmpRes.body.error.message, /already exists/i);

    // Preview in Company A advances cleanly to EMP-FIN-0002 while Company B still previews EMP-FIN-0001
    const nextARes = await request(app)
      .get(`/api/companies/${companyA._id}/employee-financial-profiles/next-code`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(nextARes.body.data.nextCode, 'EMP-FIN-0002');

    const fpB1Res = await request(app)
      .post(`/api/companies/${companyB._id}/employee-financial-profiles`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        employeeId: empListB[0]._id,
        basicSalary: 50000,
      });
    assert.equal(fpB1Res.status, 201);
    assert.equal(fpB1Res.body.data.profileCode, 'EMP-FIN-0001');

    // Updating profile blocks profileCode modification & preserves EMP-FIN-0001
    const badCodeUpdate = await request(app)
      .put(`/api/companies/${companyA._id}/employee-financial-profiles/${fp1._id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ profileCode: 'EMP-FIN-8888', basicSalary: 36000 });
    assert.notEqual(badCodeUpdate.status, 200);

    const okUpdate = await request(app)
      .put(`/api/companies/${companyA._id}/employee-financial-profiles/${fp1._id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ basicSalary: 38000 });
    assert.equal(okUpdate.status, 200);
    assert.equal(okUpdate.body.data.profileCode, 'EMP-FIN-0001');

    // Confirm legacy profileCode remains untouched
    const reloadedLegacy = await EmployeeFinancialProfile.findById(legacyProfile._id).lean();
    assert.equal(reloadedLegacy.profileCode, 'EFP-0001');
  });

  test('6. Simultaneous financial profile creation produces distinct EMP-FIN-0002..N codes without collisions', async () => {
    const empListA = await Employee.find({ companyId: companyA._id }).sort({ employeeCode: 1 }).lean();
    const batchTargets = empListA.slice(1, 5); // 4 distinct employees

    const concurrent = await Promise.all(
      batchTargets.map((emp) =>
        request(app)
          .post(`/api/companies/${companyA._id}/employee-financial-profiles`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            employeeId: emp._id,
            basicSalary: 25000,
          })
      )
    );

    concurrent.forEach((res) => assert.equal(res.status, 201));
    const generatedCodes = concurrent.map((r) => r.body.data.profileCode).sort();
    assert.deepEqual(generatedCodes, ['EMP-FIN-0002', 'EMP-FIN-0003', 'EMP-FIN-0004', 'EMP-FIN-0005']);

    const listRes = await request(app)
      .get(`/api/companies/${companyA._id}/employee-financial-profiles`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(listRes.status, 200);
    assert.equal(Array.isArray(listRes.body.data.profiles), true);
    assert.equal(listRes.body.data.profiles.length, 6);
    assert.equal(listRes.body.data.stats.total, 6);
  });
});

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import BreederBreed from '../src/models/BreederBreed.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_breed_import_test';

describe('Breeder Breed Master – Bulk Excel/CSV Import Suite', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let companyAdminToken;
  let supervisorToken;
  let accountantOnlyToken;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    const superAdminRole = await Role.findOne({ key: 'super_admin' });
    const superAdmin = await User.create({
      name: 'Super Admin Import Test',
      email: 'superadmin.breedimport@fids.local',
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
        name: 'Breeder Bulk Import Co A',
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
    const compAAdminRoleId = compARes.body.data.companyAdminRole._id;

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Other Breeder Co B',
        country: 'India',
        state: 'Maharashtra',
        city: 'Pune',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    const compAdmin = await User.create({
      name: 'Company Admin',
      email: 'compadmin.breedimport@test.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [compAAdminRoleId],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await compAdmin.populate('roles');
    companyAdminToken = generateToken(compAdmin);

    const supervisorRole = await Role.create({
      name: 'Supervisor',
      key: `c_${companyAId.slice(-6)}_supervisor`,
      code: 'SUP',
      company: companyAId,
      permissions: ['breeder.read', 'breeder_masters.read', 'breeder_masters.create'],
      status: 'active',
    });
    const supervisor = await User.create({
      name: 'Breeder Supervisor',
      email: 'supervisor.breedimport@test.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [supervisorRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await supervisor.populate('roles');
    supervisorToken = generateToken(supervisor);

    const accRole = await Role.create({
      name: 'Accountant Only',
      key: `c_${companyAId.slice(-6)}_acc_only`,
      code: 'ACC',
      company: companyAId,
      permissions: ['vouchers.read', 'ledgers.read'],
      status: 'active',
    });
    const accUser = await User.create({
      name: 'Accountant Only',
      email: 'accountant.breedimport@test.local',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxABCDEFGHIJKLMNOPQRSTUVWX01234',
      roles: [accRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await accUser.populate('roles');
    accountantOnlyToken = generateToken(accUser);

    // Seed one existing breed (BRD-001) to verify DB duplicate detection and next sequence allocation
    const seedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        breedName: 'Cobb 430Y Existing',
        speciesCategory: 'Parent Stock - Broiler',
        maleFemaleRatio: 10,
        layStartWeek: 24,
        peakLayWeek: 32,
        depletionWeek: 68,
        status: 'active',
        remarks: 'Pre-existing master breed',
      });
    assert.equal(seedRes.status, 201);
    assert.equal(seedRes.body.data.breedCode, 'BRD-001');
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
  });

  test('1. RBAC & cross-company isolation protect bulk breed import endpoints', async () => {
    const sampleRows = [
      {
        'Breed Name': 'RBAC Guard Strain',
        'Species Category': 'Parent Stock - Broiler',
        'Females per Male (1:N)': 10,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'active',
      },
    ];

    const unauth = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds/bulk-import/preview`)
      .send({ rows: sampleRows });
    assert.equal(unauth.status, 401);

    const accRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds/bulk-import/preview`)
      .set('Authorization', `Bearer ${accountantOnlyToken}`)
      .send({ rows: sampleRows });
    assert.equal(accRes.status, 403);

    const crossCompanyRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/breeds/bulk-import`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ rows: sampleRows });
    assert.equal(crossCompanyRes.status, 403);
  });

  test('2. Preview validates mandatory fields, week ordering, species, manual codes, and duplicates with row numbers', async () => {
    const rows = [
      {
        _rowNumber: 2,
        'Breed Name': 'Ross 308 Parent',
        'Species Category': 'parent stock - broiler',
        'Females per Male (1:N)': 10,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'Active',
        Description: 'Valid broiler parent stock',
      },
      {
        _rowNumber: 3,
        'Breed Name': 'cobb 430y existing',
        'Species Category': 'Parent Stock - Broiler',
        'Females per Male (1:N)': 10,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'active',
      },
      {
        _rowNumber: 4,
        'Breed Name': 'ross 308 parent',
        'Species Category': 'Parent Stock - Broiler',
        'Females per Male (1:N)': 10,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'active',
      },
      {
        _rowNumber: 5,
        'Breed Name': 'Invalid Week Strain',
        'Species Category': 'Parent Stock - Layer',
        'Females per Male (1:N)': 12,
        'Lay Start Week': 35,
        'Peak Lay Week': 32,
        'Depletion Week': 30,
        Status: 'active',
      },
      {
        _rowNumber: 6,
        'Breed Code': 'BRD-999',
        'Breed Name': 'Manual Code Strain',
        'Species Category': 'Grandparent Stock',
        'Females per Male (1:N)': 8,
        'Lay Start Week': 22,
        'Peak Lay Week': 30,
        'Depletion Week': 64,
        Status: 'active',
      },
      {
        _rowNumber: 7,
        'Breed Name': 'Bad Species & Ratio',
        'Species Category': 'Duck',
        'Females per Male (1:N)': 0,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'paused',
      },
    ];

    const res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds/bulk-import/preview`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({ rows, hasBreedCodeColumn: true });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.deepEqual(data.summary, {
      totalRecords: 6,
      validRecords: 1,
      invalidRecords: 5,
      duplicateRecords: 2,
    });
    assert.equal(data.rows[0].status, 'valid');
    assert.equal(data.rows[0].rowNumber, 2);
    assert.equal(data.rows[0].normalized.speciesCategory, 'Parent Stock - Broiler');

    assert.equal(data.rows[1].status, 'duplicate');
    assert.match(data.rows[1].errors.join(' '), /already exists/i);

    assert.equal(data.rows[2].status, 'duplicate');
    assert.match(data.rows[2].errors.join(' '), /repeats Row 2/i);

    assert.equal(data.rows[3].status, 'invalid');
    assert.match(data.rows[3].errors.join(' '), /Lay Start Week.*less than Peak Lay Week/i);
    assert.match(data.rows[3].errors.join(' '), /Peak Lay Week.*less than Depletion Week/i);

    assert.equal(data.rows[4].status, 'invalid');
    assert.match(data.rows[4].errors.join(' '), /cannot be assigned manually/i);

    assert.equal(data.rows[5].status, 'invalid');
    assert.match(data.rows[5].errors.join(' '), /Unsupported Species Category/i);
    assert.match(data.rows[5].errors.join(' '), /Females per Male/i);
    assert.match(data.rows[5].errors.join(' '), /Invalid Status/i);
  });

  test('3. Rejects oversized batch (>500 rows) and all-invalid payload cleanly without partial DB writes', async () => {
    const oversized = Array.from({ length: 501 }, (_, idx) => ({
      'Breed Name': `Bulk ${idx + 1}`,
      'Species Category': 'Other',
      'Females per Male (1:N)': 10,
      'Lay Start Week': 24,
      'Peak Lay Week': 32,
      'Depletion Week': 68,
      Status: 'active',
    }));

    const overRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds/bulk-import/preview`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ rows: oversized });
    assert.equal(overRes.status, 400);
    assert.equal(overRes.body.error.code, 'IMPORT_LIMIT_EXCEEDED');

    const badOnlyRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds/bulk-import`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        rows: [
          {
            'Breed Name': '',
            'Species Category': 'Invalid',
            'Females per Male (1:N)': -2,
            'Lay Start Week': 40,
            'Peak Lay Week': 30,
            'Depletion Week': 20,
            Status: 'active',
          },
        ],
      });
    assert.equal(badOnlyRes.status, 400);
    assert.equal(await BreederBreed.countDocuments({ company: companyAId }), 1);
  });

  test('4. Imports only valid records atomically with auto-generated sequential Breed Codes and prevents duplicates', async () => {
    const rows = [
      {
        _rowNumber: 2,
        'Breed Name': 'Hy-Line Brown',
        'Species Category': 'Commercial Layer',
        'Females per Male (1:N)': 12,
        'Lay Start Week': 18,
        'Peak Lay Week': 26,
        'Depletion Week': 80,
        Status: 'active',
        Description: 'High egg persistency layer',
      },
      {
        _rowNumber: 3,
        'Breed Name': 'Hubbard Classic',
        'Species Category': 'Parent Stock - Broiler',
        'Females per Male (1:N)': 9.5,
        'Lay Start Week': 24,
        'Peak Lay Week': 31,
        'Depletion Week': 66,
        Status: 'inactive',
        Description: 'Test inactive import row',
      },
      {
        _rowNumber: 4,
        'Breed Name': 'Cobb 430Y Existing', // duplicate -> must NOT be imported
        'Species Category': 'Parent Stock - Broiler',
        'Females per Male (1:N)': 10,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'active',
      },
      {
        _rowNumber: 5,
        'Breed Code': 'BRD-050', // manual breed code -> must NOT be imported
        'Breed Name': 'Forbidden Manual Code Breed',
        'Species Category': 'Other',
        'Females per Male (1:N)': 10,
        'Lay Start Week': 24,
        'Peak Lay Week': 32,
        'Depletion Week': 68,
        Status: 'active',
      },
    ];

    const importRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds/bulk-import`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ rows, hasBreedCodeColumn: true });

    assert.equal(importRes.status, 201);
    const data = importRes.body.data;
    assert.equal(data.importedCount, 2);
    assert.equal(data.skippedDuplicateCount, 1);
    assert.equal(data.skippedInvalidCount, 1);
    assert.deepEqual(
      data.createdBreeds.map((b) => b.breedCode),
      ['BRD-002', 'BRD-003']
    );
    assert.deepEqual(
      data.createdBreeds.map((b) => b.breedName),
      ['Hy-Line Brown', 'Hubbard Classic']
    );

    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supervisorToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 3);

    // Existing single New Breed workflow generates BRD-004 cleanly
    const singleRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        breedName: 'Lohmann LSL Lite',
        speciesCategory: 'Commercial Layer',
        maleFemaleRatio: 11,
        layStartWeek: 19,
        peakLayWeek: 28,
        depletionWeek: 78,
        status: 'active',
      });
    assert.equal(singleRes.status, 201);
    assert.equal(singleRes.body.data.breedCode, 'BRD-004');
  });
});

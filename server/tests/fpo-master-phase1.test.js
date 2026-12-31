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
import FpoCounter from '../src/models/FpoCounter.js';
import AuditLog from '../src/models/AuditLog.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { removeStoredFpoLogo } from '../src/services/fpoLogoStorageService.js';
import { createCompanyAdminToken } from './helpers/companyAdminToken.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_fpo_phase1_test';

// Minimal valid 1x1 PNG buffer (exact magic bytes + IHDR/IDAT/IEND)
const VALID_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
// Minimal valid JPEG SOI + APP0 header bytes
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

describe('MPWPCL ERP – FPO Module Phase 1 (FPO Profile / Master)', () => {
  let superAdminToken;
  let fpoOperatorToken;
  let companyAId;
  let companyBId;
  let readOnlyToken;
  let unauthorizedToken;
  let companyBOfficerToken;
  let companyAOfficerToken;
  let compAdminRoleA;
  let createdFpoId;
  let uploadedKeys = [];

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

    const [companyA, companyB] = await Promise.all([
      Company.create({
        name: 'FPO Test Company Alpha',
        code: 'FPOA',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        pinCode: '462001',
        address: '101 FPO Plaza, Bhopal',
        email: 'alpha@fpotest.in',
        mobile: '9876543210',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
      Company.create({
        name: 'FPO Test Company Beta',
        code: 'FPOB',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Indore',
        pinCode: '452001',
        address: '202 FPO Enclave, Indore',
        email: 'beta@fpotest.in',
        mobile: '9876543211',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
    ]);

    companyAId = companyA._id.toString();
    companyBId = companyB._id.toString();

    compAdminRoleA = await ensureCompanyAdminRole(companyA._id, companyA.name);
    await ensureCompanyAdminRole(companyB._id, companyB.name);

    const [readOnlyRole, noFpoRole, fpoOfficerRoleA, fpoOfficerRoleB] = await Promise.all([
      Role.create({
        key: 'fpo_viewer_only',
        code: 'FPO_VIEW',
        name: 'FPO Viewer Only',
        company: companyA._id,
        permissions: ['fpo.read'],
        isSystem: false,
      }),
      Role.create({
        key: 'accounting_only_clerk',
        code: 'ACCT_ONLY',
        name: 'Accounting Only Clerk',
        company: companyA._id,
        permissions: ['companies.read', 'ledgers.read'],
        isSystem: false,
      }),
      Role.create({
        key: 'fpo_officer_alpha',
        code: 'FPO_OFF_A',
        name: 'FPO Officer Alpha',
        company: companyA._id,
        permissions: ['fpo.read', 'fpo.create', 'fpo.update', 'fpo.disable'],
        isSystem: false,
      }),
      Role.create({
        key: 'fpo_officer_beta',
        code: 'FPO_OFF_B',
        name: 'FPO Officer Beta',
        company: companyB._id,
        permissions: ['fpo.read', 'fpo.create', 'fpo.update', 'fpo.disable'],
        isSystem: false,
      }),
    ]);

    const [readOnlyUser, unauthUser, officerUserA, officerUserB] = await Promise.all([
      User.create({
        name: 'Read Only FPO User',
        email: 'fpoviewer@fpotest.in',
        passwordHash: 'Password@123',
        roles: [readOnlyRole._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
      User.create({
        name: 'Accounting Staff',
        email: 'acctstaff@fpotest.in',
        passwordHash: 'Password@123',
        roles: [noFpoRole._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
      User.create({
        name: 'Officer Alpha',
        email: 'officera@fpotest.in',
        passwordHash: 'Password@123',
        roles: [fpoOfficerRoleA._id],
        assignedCompanies: [companyA._id],
        status: 'active',
      }),
      User.create({
        name: 'Officer Beta',
        email: 'officerb@fpotest.in',
        passwordHash: 'Password@123',
        roles: [fpoOfficerRoleB._id],
        assignedCompanies: [companyB._id],
        status: 'active',
      }),
    ]);

    await Promise.all([
      readOnlyUser.populate('roles'),
      unauthUser.populate('roles'),
      officerUserA.populate('roles'),
      officerUserB.populate('roles'),
    ]);

    readOnlyToken = generateToken(readOnlyUser);
    unauthorizedToken = generateToken(unauthUser);
    companyAOfficerToken = generateToken(officerUserA);
    companyBOfficerToken = generateToken(officerUserB);
    fpoOperatorToken = await createCompanyAdminToken([companyA, companyB]);
  });

  after(async () => {
    for (const key of uploadedKeys) {
      await removeStoredFpoLogo(key);
    }
    await Fpo.deleteMany({}).catch(() => {});
    await FpoCounter.deleteMany({}).catch(() => {});
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('13a. Logo Upload – Reject invalid file format and oversized (>2MB) image, accept valid PNG & JPEG', async () => {
    // Reject SVG/text masquerading as file
    const badExtRes = await request(app)
      .post('/api/fpos/logo')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .attach('logo', Buffer.from('<svg></svg>'), { filename: 'logo.svg', contentType: 'image/svg+xml' });
    assert.equal(badExtRes.status, 400);

    // Reject fake PNG bytes
    const fakePngRes = await request(app)
      .post('/api/fpos/logo')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .attach('logo', Buffer.from('not-actually-a-png'), { filename: 'fake.png', contentType: 'image/png' });
    assert.equal(fakePngRes.status, 400);

    // Reject >2MB upload
    const oversized = Buffer.concat([VALID_PNG_BUFFER, Buffer.alloc(2 * 1024 * 1024 + 512, 0)]);
    const bigRes = await request(app)
      .post('/api/fpos/logo')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .attach('logo', oversized, { filename: 'huge.png', contentType: 'image/png' });
    assert.equal(bigRes.status, 400);

    // Accept valid PNG via multipart/form-data
    const pngRes = await request(app)
      .post('/api/fpos/logo')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .attach('logo', VALID_PNG_BUFFER, { filename: 'fpo-badge.png', contentType: 'image/png' });
    assert.equal(pngRes.status, 201);
    assert.ok(pngRes.body.data.logo.storageKey.endsWith('.png'));
    assert.match(pngRes.body.data.logo.url, /^\/api\/fpos\/logos\//);
    uploadedKeys.push(pngRes.body.data.logo.storageKey);

    // Accept valid JPEG via base64 JSON payload
    const jpgRes = await request(app)
      .post('/api/fpos/logo')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fileName: 'fpo-mark.jpg',
        mimeType: 'image/jpeg',
        dataBase64: VALID_JPEG_BUFFER.toString('base64'),
      });
    assert.equal(jpgRes.status, 201);
    assert.ok(jpgRes.body.data.logo.storageKey.endsWith('.jpg'));
    uploadedKeys.push(jpgRes.body.data.logo.storageKey);

    // Logo fetch endpoint requires auth (401 unauthenticated, 200 authenticated)
    const unauthLogoFetch = await request(app).get(pngRes.body.data.logo.url);
    assert.equal(unauthLogoFetch.status, 401);

    const authLogoFetch = await request(app)
      .get(pngRes.body.data.logo.url)
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(authLogoFetch.status, 200);
    assert.equal(authLogoFetch.headers['content-type'], 'image/png');
  });

  test('1. Valid FPO Creation – Dynamic auto FPO code, configurable registration, 3 separate addresses, logo metadata only', async () => {
    const configRes = await request(app)
      .get('/api/fpos/config')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(configRes.status, 200);
    assert.deepEqual(
      configRes.body.data.registrationTypes.map((t) => t.label),
      ['Producer Company Act', 'Cooperative Society Act']
    );

    const nextCodeRes = await request(app)
      .get('/api/fpos/next-code')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(nextCodeRes.status, 200);
    assert.equal(nextCodeRes.body.data.nextCode, 'FPO-001'); // Dynamic, NOT hardcoded FPO-019

    const logoRes = await request(app)
      .post('/api/fpos/logo')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .attach('logo', VALID_PNG_BUFFER, { filename: 'narmada-logo.png', contentType: 'image/png' });
    assert.equal(logoRes.status, 201);
    uploadedKeys.push(logoRes.body.data.logo.storageKey);

    const createRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpoName: 'Narmada Kisan Producer Company Limited',
        registeredUnder: 'Producer Company (Companies Act, 2013)',
        dateOfIncorporation: '2021-06-15',
        cinOrRegNo: 'U01110MP2021PTC055432',
        faceValuePerShare: 10,
        pan: 'aaacn1234a',
        tan: 'bpln12345a',
        gstin: '23AAACN1234A1Z5',
        pfRegistrationCode: 'MPBPL1234567000',
        esicRegistrationCode: 'ESIC18000123',
        professionalTaxNo: 'PTMP998877',
        registeredAddress: 'Plot 12, Krishi Upaj Mandi Road, Sehore, MP 466001',
        officeAddress: '2nd Floor, Kisan Bhawan, Arera Colony, Bhopal, MP 462016',
        communicationAddress: 'PO Box 44, Habibganj Post Office, Bhopal, MP 462016',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        pinCode: '466001',
        mobile: '+91 9826011223',
        officialEmail: 'Office@NarmadaFPO.org',
        personalEmail: 'director.narmada@gmail.com',
        logo: logoRes.body.data.logo,
        status: 'active',
      });

    assert.equal(createRes.status, 201);
    const fpo = createRes.body.data.fpo;
    createdFpoId = fpo.id;
    assert.equal(fpo.fpoCode, 'FPO-001');
    assert.equal(fpo.pan, 'AAACN1234A');
    assert.equal(fpo.tan, 'BPLN12345A');
    assert.equal(fpo.officialEmail, 'office@narmadafpo.org');
    assert.equal(fpo.mobile, '9826011223');
    // The name used before the list was reduced is saved as the new one
    assert.equal(fpo.registeredUnder, 'Producer Company Act');
    assert.deepEqual([fpo.country, fpo.state, fpo.district, fpo.pinCode], ['India', 'Madhya Pradesh', 'Sehore', '466001']);
    assert.notEqual(fpo.registeredAddress, fpo.officeAddress);
    assert.notEqual(fpo.officeAddress, fpo.communicationAddress);

    // 15. Verify MongoDB stored doc has metadata only (no binary/data URI) and audit log recorded
    const dbDoc = await Fpo.findById(createdFpoId).lean();
    assert.ok(dbDoc);
    assert.equal(dbDoc.logo.storageKey, logoRes.body.data.logo.storageKey);
    assert.ok(!dbDoc.logo.url.startsWith('data:'));
    const audit = await AuditLog.findOne({ action: 'FPO_CREATED', 'details.fpoCode': 'FPO-001' }).lean();
    assert.ok(audit);
  });

  test('2-7 & 13b. Field Validation – Missing mandatory fields, bad PAN, bad TAN, bad emails, bad mobile, negative face value, inline binary rejection', async () => {
    // Missing mandatory fields
    const emptyRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({});
    assert.equal(emptyRes.status, 400);

    const baseValid = {
      fpoName: 'Validation Test Cooperative Society',
      registeredUnder: 'Cooperative Societies Act',
      dateOfIncorporation: '2022-01-10',
      cinOrRegNo: 'MP/COOP/2022/8891',
      faceValuePerShare: 100,
      pan: 'AABCV1122B',
      tan: 'BPLV55443C',
      registeredAddress: 'Reg Street 10, Vidisha',
      officeAddress: 'Office Complex 22, Vidisha',
      communicationAddress: 'Post Box 5, Vidisha',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Sehore',
      pinCode: '466001',
      mobile: '9826099887',
      officialEmail: 'contact@vidishafpo.in',
    };

    // 3. Invalid PAN
    const badPan = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...baseValid, pan: 'BADPAN123' });
    assert.equal(badPan.status, 400);

    // 4. Invalid TAN
    const badTan = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...baseValid, tan: '12345ABCDE' });
    assert.equal(badTan.status, 400);

    // 5. Invalid official email & invalid personal email
    const badEmail1 = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...baseValid, officialEmail: 'invalid@domain' });
    assert.equal(badEmail1.status, 400);

    const badEmail2 = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...baseValid, personalEmail: 'bad..email@gmail.com' });
    assert.equal(badEmail2.status, 400);

    // 6. Invalid mobile
    const badMobile = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...baseValid, mobile: '12345' });
    assert.equal(badMobile.status, 400);

    // 7. Negative Share Face Value
    const negShare = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...baseValid, faceValuePerShare: -10 });
    assert.equal(negShare.status, 400);

    // Reject inline base64 image in JSON logo field
    const inlineBinary = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        ...baseValid,
        logo: { url: 'data:image/png;base64,iVBORw==', storageKey: 'x.png', mimeType: 'image/png', size: 10 },
      });
    assert.equal(inlineBinary.status, 400);

    // Companies Act rejects non-CIN format
    const badCinForCompany = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        ...baseValid,
        registeredUnder: 'Producer Company (Companies Act, 2013)',
        cinOrRegNo: 'NOT-A-21-CHAR-CIN',
      });
    assert.equal(badCinForCompany.status, 400);

    // Country, State, District and Pin Code are mandatory; only the two listed Acts are accepted
    for (const [field, value] of [
      ['country', ''], ['state', ' '], ['district', undefined], ['pinCode', ''], ['pinCode', '46600'], ['pinCode', '066001'],
      ['registeredUnder', 'Societies Registration Act, 1860'], ['registeredUnder', 'Section 8 Company (Companies Act, 2013)'],
    ]) {
      const res = await request(app)
        .post('/api/fpos')
        .set('Authorization', `Bearer ${fpoOperatorToken}`)
        .send({ ...baseValid, [field]: value });
      assert.equal(res.status, 400, `${field}=${value}`);
      assert.ok(JSON.stringify(res.body).includes(`"${field}"`), JSON.stringify(res.body));
    }

    // Valid Cooperative Society Act non-CIN registration succeeds
    const validCoop = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send(baseValid);
    assert.equal(validCoop.status, 201);
    assert.equal(validCoop.body.data.fpo.fpoCode, 'FPO-002');
  });

  test('8. Duplicate Prevention & Migration Code Preservation – Duplicate FPO Code, CIN/Reg No., and PAN rejected; migrated gap preserved', async () => {
    const dupBase = {
      fpoName: 'Duplicate Check FPO Ltd',
      registeredUnder: 'Cooperative Society Act',
      dateOfIncorporation: '2020-05-01',
      cinOrRegNo: 'SOC/MP/2020/7777',
      faceValuePerShare: 50,
      pan: 'AAACD9988K',
      tan: 'BPLD88776L',
      registeredAddress: 'Address 1, Sehore',
      officeAddress: 'Address 2, Sehore',
      communicationAddress: 'Address 3, Sehore',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Sehore',
      pinCode: '466001',
      mobile: '9826055443',
      officialEmail: 'dup@fpo.org',
    };

    // Duplicate FPO Code
    const dupCodeRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...dupBase, fpoCode: 'FPO-001' });
    assert.equal(dupCodeRes.status, 409);

    // Duplicate CIN/Reg No.
    const dupCinRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...dupBase, cinOrRegNo: 'U01110MP2021PTC055432' });
    assert.equal(dupCinRes.status, 409);

    // Duplicate PAN
    const dupPanRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...dupBase, pan: 'AAACN1234A' });
    assert.equal(dupPanRes.status, 409);

    // Controlled migration code preservation (e.g. importing FPO-018 advances dynamic sequence to FPO-019)
    const migRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ ...dupBase, fpoCode: 'FPO-018', isMigrated: true });
    assert.equal(migRes.status, 201);
    assert.equal(migRes.body.data.fpo.fpoCode, 'FPO-018');

    const previewAfterMig = await request(app)
      .get('/api/fpos/next-code')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(previewAfterMig.status, 200);
    assert.equal(previewAfterMig.body.data.nextCode, 'FPO-019');
  });

  test('9 & 10. View, Listing Filters/Search & Edit – Masked PAN in list, immutable fpoCode, independent 3 addresses on edit', async () => {
    // List with search by FPO Code
    const listRes = await request(app)
      .get('/api/fpos?search=FPO-001&status=active&page=1&limit=10')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.fpos.length, 1);
    assert.equal(listRes.body.data.fpos[0].panMasked, 'AA••••234A');
    assert.equal(listRes.body.data.fpos[0].pan, undefined); // Full PAN never exposed in list

    // View details returns full profile
    const detailRes = await request(app)
      .get(`/api/fpos/${createdFpoId}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.fpo.pan, 'AAACN1234A');

    // Attempt to mutate immutable fpoCode fails
    const immutableCodeRes = await request(app)
      .put(`/api/fpos/${createdFpoId}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ fpoCode: 'FPO-999' });
    assert.equal(immutableCodeRes.status, 400);

    // Valid Edit preserves fpoCode and updates independent addresses
    const editRes = await request(app)
      .put(`/api/fpos/${createdFpoId}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({
        fpoName: 'Narmada Kisan Producer Co. Ltd. (Updated)',
        faceValuePerShare: 25,
        officeAddress: 'Updated Office Suite 5, Bhopal',
        communicationAddress: 'Updated Postal Counter 9, Bhopal',
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.fpo.fpoCode, 'FPO-001');
    assert.equal(editRes.body.data.fpo.faceValuePerShare, 25);
    assert.equal(editRes.body.data.fpo.registeredAddress, 'Plot 12, Krishi Upaj Mandi Road, Sehore, MP 466001');
    assert.equal(editRes.body.data.fpo.officeAddress, 'Updated Office Suite 5, Bhopal');
    assert.equal(editRes.body.data.fpo.communicationAddress, 'Updated Postal Counter 9, Bhopal');
  });

  test('11. Deactivate & Reactivate FPO – Safe status toggle preserves record & records audit trail', async () => {
    const deactRes = await request(app)
      .patch(`/api/fpos/${createdFpoId}/status`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ status: 'inactive' });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.data.fpo.status, 'inactive');

    const inactiveFilterRes = await request(app)
      .get('/api/fpos?status=inactive')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(inactiveFilterRes.status, 200);
    assert.ok(inactiveFilterRes.body.data.fpos.some((r) => r.fpoCode === 'FPO-001'));

    const reactRes = await request(app)
      .patch(`/api/fpos/${createdFpoId}/status`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`)
      .send({ status: 'active' });
    assert.equal(reactRes.status, 200);
    assert.equal(reactRes.body.data.fpo.status, 'active');

    const [deactAudit, reactAudit] = await Promise.all([
      AuditLog.findOne({ action: 'FPO_DEACTIVATED', 'details.fpoCode': 'FPO-001' }).lean(),
      AuditLog.findOne({ action: 'FPO_ACTIVATED', 'details.fpoCode': 'FPO-001' }).lean(),
    ]);
    assert.ok(deactAudit && reactAudit);
  });

  test('11b. FPOs saved before the location fields existed keep working', async () => {
    const auth = (r) => r.set('Authorization', `Bearer ${fpoOperatorToken}`);
    const { insertedId } = await Fpo.collection.insertOne({
      fpoCode: 'FPO-OLD1', fpoName: 'Old Record FPO', registeredUnder: 'Societies Registration Act, 1860',
      dateOfIncorporation: new Date('2020-01-01'), cinOrRegNo: 'OLD/REG/1', faceValuePerShare: 10, pan: 'AABCO1234A', tan: 'BPLO12345A',
      registeredAddress: 'Old Address', officeAddress: 'Old Address', communicationAddress: 'Old Address',
      mobile: '9826011999', officialEmail: 'old@fpotest.in', status: 'active', company: null,
    });
    for (const status of ['inactive', 'active']) {
      assert.equal((await auth(request(app).patch(`/api/fpos/${insertedId}/status`)).send({ status })).status, 200);
    }
    assert.equal((await auth(request(app).get(`/api/fpos/${insertedId}`))).body.data.fpo.pinCode, '');
    assert.equal((await auth(request(app).put(`/api/fpos/${insertedId}`)).send({ fpoName: 'Old Record FPO 2' })).status, 400);

    const location = { country: 'India', state: 'Madhya Pradesh', district: 'Betul', pinCode: '460001' };
    const kept = await auth(request(app).put(`/api/fpos/${insertedId}`)).send(location);
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    assert.deepEqual([kept.body.data.fpo.registeredUnder, kept.body.data.fpo.district], ['Societies Registration Act, 1860', 'Betul']);
    const moved = await auth(request(app).put(`/api/fpos/${insertedId}`)).send({ registeredUnder: 'Cooperative Society Act' });
    assert.equal(moved.body.data.fpo.registeredUnder, 'Cooperative Society Act');
    await Fpo.collection.deleteOne({ _id: insertedId });
  });

  test('12 & 14. RBAC Authorization, Cross-Company Isolation & Error Handling', async () => {
    // 401 unauthenticated
    const unauthRes = await request(app).get('/api/fpos');
    assert.equal(unauthRes.status, 401);

    // 403 Super Admin: FPO is an operational module
    const superRes = await request(app).get('/api/fpos').set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(superRes.status, 403);

    // 403 unrelated role without fpo.* permissions
    const forbiddenUserRes = await request(app)
      .get('/api/fpos')
      .set('Authorization', `Bearer ${unauthorizedToken}`);
    assert.equal(forbiddenUserRes.status, 403);

    // Read-only user can list/view central FPO, blocked from create/update/deactivate
    const roListRes = await request(app)
      .get('/api/fpos')
      .set('Authorization', `Bearer ${readOnlyToken}`);
    assert.equal(roListRes.status, 200);

    const roCreateRes = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({});
    assert.equal(roCreateRes.status, 403);

    const roEditRes = await request(app)
      .put(`/api/fpos/${createdFpoId}`)
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({ fpoName: 'Blocked Edit' });
    assert.equal(roEditRes.status, 403);

    const roStatusRes = await request(app)
      .patch(`/api/fpos/${createdFpoId}/status`)
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({ status: 'inactive' });
    assert.equal(roStatusRes.status, 403);

    // Company A FPO Officer creates Company A scoped FPO; Company B FPO Officer is blocked from reading or editing it
    const officerACreate = await request(app)
      .post('/api/fpos')
      .set('Authorization', `Bearer ${companyAOfficerToken}`)
      .set('X-Company-Id', companyAId)
      .send({
        fpoName: 'Alpha Scoped FPO Society',
        registeredUnder: 'Cooperative Societies Act',
        dateOfIncorporation: '2023-03-12',
        cinOrRegNo: 'ALPHA/REG/2023/101',
        faceValuePerShare: 100,
        pan: 'AABCA4455M',
        tan: 'BPLA44556N',
        registeredAddress: 'Alpha Reg Address',
        officeAddress: 'Alpha Office Address',
        communicationAddress: 'Alpha Comm Address',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        pinCode: '466001',
        mobile: '9826012345',
        officialEmail: 'alpha.fpo@fpotest.in',
      });
    assert.equal(officerACreate.status, 201);
    const alphaFpoId = officerACreate.body.data.fpo.id;

    const crossCompanyRead = await request(app)
      .get(`/api/fpos/${alphaFpoId}`)
      .set('Authorization', `Bearer ${companyBOfficerToken}`)
      .set('X-Company-Id', companyBId);
    assert.equal(crossCompanyRead.status, 403);

    const crossCompanyUpdate = await request(app)
      .put(`/api/fpos/${alphaFpoId}`)
      .set('Authorization', `Bearer ${companyBOfficerToken}`)
      .set('X-Company-Id', companyBId)
      .send({ fpoName: 'Tampered by Company B' });
    assert.equal(crossCompanyUpdate.status, 403);

    // 14. Error handling: bad ObjectId & non-existent ObjectId
    const badIdRes = await request(app)
      .get('/api/fpos/not-an-object-id')
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(badIdRes.status, 400);

    const notFoundRes = await request(app)
      .get(`/api/fpos/${new mongoose.Types.ObjectId().toString()}`)
      .set('Authorization', `Bearer ${fpoOperatorToken}`);
    assert.equal(notFoundRes.status, 404);
  });

  test('15. DB Indexes, RBAC Registry Integration & Existing Module Safety', async () => {
    // Verify Fpo indexes exist cleanly (fpoCode, cinOrRegNo, pan unique; gstin partial unique)
    await Fpo.syncIndexes();
    const indexes = await Fpo.collection.indexes();
    const hasFpoCodeUnique = indexes.some((idx) => idx.key?.fpoCode === 1 && idx.unique === true);
    const hasCinUnique = indexes.some((idx) => idx.key?.cinOrRegNo === 1 && idx.unique === true);
    const hasPanUnique = indexes.some((idx) => idx.key?.pan === 1 && idx.unique === true);
    const hasGstinPartialUnique = indexes.some(
      (idx) => idx.key?.gstin === 1 && idx.unique === true && Boolean(idx.partialFilterExpression)
    );
    assert.equal(hasFpoCodeUnique, true);
    assert.equal(hasCinUnique, true);
    assert.equal(hasPanUnique, true);
    assert.equal(hasGstinPartialUnique, true);

    // Verify permissions registry includes fpo while preserving all existing high-level ERP modules
    const regRes = await request(app)
      .get(`/api/roles/permissions-registry?companyId=${companyAId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(regRes.status, 200);
    assert.ok(Array.isArray(regRes.body.data.highLevelModules) && regRes.body.data.highLevelModules.length >= 11);
    assert.ok(regRes.body.data.modules.some((m) => m.id === 'fpo'));
    assert.ok(regRes.body.data.moduleTree.some((m) => m.id === 'fpo_management'));
  });

  test('16. Existing Company, Branch, Accounting & RBAC flows remain unaffected', async () => {
    // Seed accounting masters for Company A cleanly
    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);

    assert.ok(compAdminRoleA);
    const compAdminA = await User.create({
      name: 'Company Admin A Check',
      email: 'compadmin.a@fpotest.in',
      passwordHash: 'Password@123',
      roles: [compAdminRoleA._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await compAdminA.populate('roles');
    const compAdminAToken = generateToken(compAdminA);

    // Company list/get still works
    const companiesRes = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(companiesRes.status, 200);
    assert.ok(companiesRes.body.data.companies.length >= 2);

    // Branch creation & listing still works independently
    const branchDoc = await Branch.create({
      company: companyAId,
      name: 'FPO Check Branch',
      code: 'BR-CHK-1',
      status: 'active',
      isPrimary: true,
    });
    const branchListRes = await request(app)
      .get(`/api/companies/${companyAId}/branches`)
      .set('Authorization', `Bearer ${compAdminAToken}`)
      .set('X-Company-Id', companyAId);
    assert.equal(branchListRes.status, 200);
    assert.ok(branchListRes.body.data.branches.some((b) => b._id === branchDoc._id.toString()));

    // Accounting ledgers & trial balance report still work cleanly
    const ledgersRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${compAdminAToken}`)
      .set('X-Company-Id', companyAId);
    assert.equal(ledgersRes.status, 200);
    assert.ok(Array.isArray(ledgersRes.body.data.ledgers) && ledgersRes.body.data.ledgers.length > 0);

    const tbRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${compAdminAToken}`)
      .set('X-Company-Id', companyAId);
    assert.equal(tbRes.status, 200);

    // Supervisor role strictly cannot access FPO Master endpoints
    const supRole = await Role.create({
      key: `sup_fpo_block_${Date.now()}`,
      code: 'SUPERVISOR',
      name: 'Supervisor',
      company: companyAId,
      permissions: ['breeder_sheds.read', 'breeder_flocks.read'],
      isSystem: false,
    });
    const supUser = await User.create({
      name: 'Breeder Supervisor Only',
      email: 'bsup.fpo@fpotest.in',
      passwordHash: 'Password@123',
      roles: [supRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    await supUser.populate('roles');
    const supToken = generateToken(supUser);

    const supFpoRes = await request(app)
      .get('/api/fpos')
      .set('Authorization', `Bearer ${supToken}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(supFpoRes.status, 403);
  });
});

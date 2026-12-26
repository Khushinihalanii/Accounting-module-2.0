import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Fpo from '../src/models/Fpo.js';
import MasterSequence from '../src/models/MasterSequence.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
const VALID_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FPO_LOGO_URL = '/api/fpos/logos/11111111-2222-3333-4444-555555555555.png';
const BRANCH_PNG_OVERRIDE_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACcRAwV7X0uLAAAAAElFTkSuQmCC';

describe('Branch Profile 25-Field Specification & FPO Integration', () => {
  let superAdminToken;
  let unauthorizedToken;
  let companyAdminToken;
  let dualFpoAdminToken;

  let fpoOneId;
  let fpoOneCode;
  let masterFpoId;
  let masterFpoCode;
  let fpoTwoId;
  let fpoTwoCode;
  let legacyBranchId;
  let createdBranchId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    let superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdmin) {
      await request(app).post('/api/auth/setup-admin').send({
        name: 'Super Administrator',
        email: 'admin@fids.local',
        password: 'AdminPassword123!',
        setupKey: env.superAdminSetupKey,
      });
      superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdmin);

    // Clean up any leftover test companies/branches from prior runs of this suite
    const oldFpos = await Company.find({
      name: { $in: ['Narmada Producer FPO Ltd', 'Malwa Agri FPO Ltd'] },
    }).select('_id');
    const oldIds = oldFpos.map((c) => c._id);
    if (oldIds.length > 0) {
      await Branch.deleteMany({ company: { $in: oldIds } });
      await MasterSequence.deleteMany({ company: { $in: oldIds } });
      await Company.deleteMany({ _id: { $in: oldIds } });
    }

    // Create FPO 1 (Madhya Pradesh GSTIN 23...)
    const fpo1Res = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Narmada Producer FPO Ltd',
        mailingName: 'Narmada Producer FPO Ltd',
        fpoCode: 'FPO-NRMD',
        registeredUnder: 'Companies Act, 2013 (Producer Company)',
        dateOfIncorporation: '2021-05-15',
        cinNumber: 'U01110MP2021PTC056789',
        pan: 'AABCN1234F',
        tanNumber: 'BPLN12345E',
        gstRegistrationType: 'Regular',
        gstin: '23AABCN1234F1Z5',
        pfRegistrationCode: 'MPBPL0099112000',
        esicRegistrationCode: '18000567890000101',
        ptOrganizationNo: 'PT-ORG-2021-88',
        ptEmployerNo: 'PT-EMP-2021-99',
        address: 'Plot 14, Krishi Upaj Mandi Road, Sehore, MP',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Sehore',
        pinCode: '466001',
        logo: VALID_PNG_DATA_URI,
        mobileCountryCode: '+91',
        mobile: '9876543210',
        email: 'office@narmada-branch-test.org',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(fpo1Res.status, 201);
    fpoOneId = fpo1Res.body.data.company._id;
    fpoOneCode = fpo1Res.body.data.company.fpoCode;

    // Create FPO 2 (Maharashtra GSTIN 27...)
    const fpo2Res = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Malwa Agri FPO Ltd',
        mailingName: 'Malwa Agri FPO Ltd',
        registeredUnder: 'Co-operative Societies Act',
        dateOfIncorporation: '2022-08-20',
        cinNumber: 'COOP-MH-2022-1122',
        pan: 'AAACM4321K',
        tanNumber: 'MUMM54321D',
        gstRegistrationType: 'Regular',
        gstin: '27AAACM4321K1Z8',
        address: 'Sector B, APMC Market Yard, Nashik, MH',
        country: 'India',
        state: 'Maharashtra',
        city: 'Nashik',
        pinCode: '422001',
        mobileCountryCode: '+91',
        mobile: '9876543210',
        email: 'office@malwa-branch-test.org',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(fpo2Res.status, 201);
    fpoTwoId = fpo2Res.body.data.company._id;
    fpoTwoCode = fpo2Res.body.data.company.fpoCode;
    assert.ok(/^FPO-\d{3}$/.test(fpoTwoCode), 'Expected auto-generated FPO-XXX code when omitted');

    // FPO Master record of company 1: this is what branches select and inherit from
    await Fpo.deleteMany({ $or: [{ fpoCode: 'FPO-NRMD-M' }, { pan: 'AABCN1234F' }] });
    const masterFpo = await Fpo.create({
      fpoCode: 'FPO-NRMD-M',
      fpoName: 'Narmada Farmers Master FPO',
      registeredUnder: 'Companies Act, 2013 (Producer Company)',
      dateOfIncorporation: '2021-05-15',
      cinOrRegNo: 'U01110MP2021PTC056789',
      faceValuePerShare: 10,
      pan: 'AABCN1234F',
      tan: 'BPLN12345E',
      gstin: '23AABCN1234F1Z5',
      pfRegistrationCode: 'MPBPL0099112000',
      esicRegistrationCode: '18000567890000101',
      professionalTaxNo: 'PT-ORG-2021-88',
      registeredAddress: 'Plot 14, Krishi Upaj Mandi Road, Sehore, MP',
      officeAddress: 'Mandi Road, Sehore, MP',
      communicationAddress: 'Mandi Road, Sehore, MP',
      mobile: '9876500000',
      officialEmail: 'office@narmadafpo.org',
      logo: { url: FPO_LOGO_URL, mimeType: 'image/png', size: 100 },
      company: fpoOneId,
    });
    masterFpoId = masterFpo._id.toString();
    masterFpoCode = masterFpo.fpoCode;

    // Legacy branch (without 25-field profile extras) to verify backward compatibility
    const legacy = await Branch.create({
      company: fpoOneId,
      name: 'Legacy Collection Unit',
      code: 'LEG-001',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      status: 'active',
    });
    legacyBranchId = legacy._id.toString();

    // Clean up any leftover test roles/users/companies/branches from prior runs
    await Role.deleteMany({ key: { $in: ['test_branch_viewer'] } });
    await User.deleteMany({
      email: { $in: ['unauth-branch@fids.local', 'fpo1-admin@fids.local', 'dual-fpo-admin@fids.local'] },
    });

    // Roles & Users for RBAC tests
    const compAdminRole = await Role.findOne({
      company: fpoOneId,
      isSystem: true,
      $or: [{ code: 'COMP_ADMIN' }, { key: { $regex: /_company_admin$/i } }],
    });
    const comp2AdminRole = await Role.findOne({
      company: fpoTwoId,
      isSystem: true,
      $or: [{ code: 'COMP_ADMIN' }, { key: { $regex: /_company_admin$/i } }],
    });
    const viewerRole = await Role.create({
      name: 'Branch Viewer Test',
      key: 'test_branch_viewer',
      code: 'TEST_VIEWER',
      company: fpoOneId,
      permissions: ['companies.read', 'branches.read'],
      status: 'active',
    });

    const unauthUser = await User.create({
      name: 'Read Only Viewer',
      email: 'unauth-branch@fids.local',
      passwordHash: 'ViewerPass123!',
      roles: [viewerRole._id],
      assignedCompanies: [fpoOneId],
      allBranchesAccess: true,
      status: 'active',
    });
    unauthorizedToken = generateToken(unauthUser);

    const fpo1Admin = await User.create({
      name: 'FPO1 Admin',
      email: 'fpo1-admin@fids.local',
      passwordHash: 'AdminPass123!',
      roles: [compAdminRole._id],
      assignedCompanies: [fpoOneId],
      allBranchesAccess: true,
      status: 'active',
    });
    companyAdminToken = generateToken(fpo1Admin);

    const dualAdmin = await User.create({
      name: 'Dual FPO Admin',
      email: 'dual-fpo-admin@fids.local',
      passwordHash: 'AdminPass123!',
      roles: [compAdminRole._id, comp2AdminRole._id],
      assignedCompanies: [fpoOneId, fpoTwoId],
      allBranchesAccess: true,
      status: 'active',
    });
    dualFpoAdminToken = generateToken(dualAdmin);
  });

  after(async () => {
    const ids = [fpoOneId, fpoTwoId].filter(Boolean);
    if (ids.length > 0) {
      await Branch.deleteMany({ company: { $in: ids } });
      await MasterSequence.deleteMany({ company: { $in: ids } });
      await Company.deleteMany({ _id: { $in: ids } });
      await Fpo.deleteMany({ _id: masterFpoId });
    }
    await Role.deleteMany({ key: { $in: ['test_branch_viewer'] } });
    await User.deleteMany({
      email: { $in: ['unauth-branch@fids.local', 'fpo1-admin@fids.local', 'dual-fpo-admin@fids.local'] },
    });
    await disconnectDB();
  });

  test('1-3. Auto-generates BRN-001..003, auto-fills FPO Master fields, and preserves source FPO record', async () => {
    const previewRes = await request(app)
      .get(`/api/companies/${fpoOneId}/branches/next-code?prefix=BRN`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.nextCode, 'BRN-001');

    // Reject manual Branch Code tampering in BRN profile mode
    const manualCodeRes = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        code: 'MANUAL-999',
        fpoId: masterFpoId,
        name: 'Tampered Code Branch',
        officeAddress: 'Main Road, Sehore',
        communicationAddress: 'Main Road, Sehore',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        pinCode: '466001',
        mobile: '9876543210',
        email: 'tampered@narmadafpo.org',
      });
    assert.equal(manualCodeRes.status, 400);

    // Valid Branch Creation with BRN-001 auto-generation & FPO auto-fill
    const createRes = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        autoGenerateCode: true,
        fpoId: masterFpoId,
        name: 'Sehore Mandi Branch',
        officeAddress: 'Shop 12, Mandi Parisar, Sehore',
        communicationAddress: 'Post Box 4, Sehore',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        pinCode: '466001',
        mobile: '9876543210',
        email: 'sehore@narmadafpo.org',
        personalEmail: 'manager.sehore@example.com',
        hasSeparateGstin: false,
        useFpoLogo: true,
      });
    assert.equal(createRes.status, 201);
    const branch = createRes.body.data.branch;
    createdBranchId = branch._id;

    assert.equal(branch.code, 'BRN-001');
    assert.equal(branch.fpoId, masterFpoId);
    assert.equal(branch.fpoCode, masterFpoCode);
    assert.equal(branch.fpoName, 'Narmada Farmers Master FPO');
    assert.equal(branch.registeredUnder, 'Companies Act, 2013 (Producer Company)');
    assert.ok(branch.dateOfIncorporation);
    assert.equal(branch.cinNumber, 'U01110MP2021PTC056789');
    assert.equal(branch.pan, 'AABCN1234F');
    assert.equal(branch.tanNumber, 'BPLN12345E');
    assert.equal(branch.gstin, '23AABCN1234F1Z5');
    assert.equal(branch.pfRegistrationCode, 'MPBPL0099112000');
    assert.equal(branch.esicRegistrationCode, '18000567890000101');
    assert.equal(branch.ptOrganizationNo, 'PT-ORG-2021-88');
    assert.equal(branch.ptEmployerNo, '', 'FPO Master has no employer PT number, so none may be shown');
    assert.equal(branch.registeredAddress, 'Plot 14, Krishi Upaj Mandi Road, Sehore, MP');
    assert.equal(branch.officeAddress, 'Shop 12, Mandi Parisar, Sehore');
    assert.equal(branch.address, 'Shop 12, Mandi Parisar, Sehore');
    assert.equal(branch.communicationAddress, 'Post Box 4, Sehore');
    assert.equal(branch.district, 'Sehore');
    assert.equal(branch.city, 'Sehore');
    assert.equal(branch.mobile, '9876543210');
    assert.equal(branch.phone, '9876543210');
    assert.equal(branch.effectiveLogo, FPO_LOGO_URL);

    // Second & third sequential codes BRN-002 & BRN-003
    const create2 = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        autoGenerateCode: true,
        fpoId: masterFpoId,
        name: 'Ashta Branch',
        officeAddress: 'Station Road, Ashta',
        communicationAddress: 'Station Road, Ashta',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Ashta',
        pinCode: '466116',
        mobile: '9826012345',
        email: 'ashta@narmadafpo.org',
      });
    assert.equal(create2.status, 201);
    assert.equal(create2.body.data.branch.code, 'BRN-002');

    const create3 = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        autoGenerateCode: true,
        fpoId: masterFpoId,
        name: 'Nasrullaganj Branch',
        officeAddress: 'Bus Stand Road, Nasrullaganj',
        communicationAddress: 'Bus Stand Road, Nasrullaganj',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Sehore',
        pinCode: '466331',
        mobile: '9826098765',
        email: 'nas@narmadafpo.org',
      });
    assert.equal(create3.status, 201);
    assert.equal(create3.body.data.branch.code, 'BRN-003');
  });

  test('4-5. Supports FPO GST inheritance across states & separate state-specific GSTIN override', async () => {
    // Inherit FPO1 MP GSTIN (23...) even when operational branch is in Maharashtra without separate GSTIN
    const inheritedCrossState = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${dualFpoAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        autoGenerateCode: true,
        fpoId: masterFpoId,
        name: 'Pune Liaison Desk',
        officeAddress: 'FC Road, Pune',
        communicationAddress: 'FC Road, Pune',
        country: 'India',
        state: 'Maharashtra',
        district: 'Pune',
        pinCode: '411004',
        mobile: '9811122233',
        email: 'pune@narmadafpo.org',
        hasSeparateGstin: false,
      });
    assert.equal(inheritedCrossState.status, 201);
    assert.equal(inheritedCrossState.body.data.branch.gstin, '23AABCN1234F1Z5');

    // Enable separate state GSTIN in Maharashtra matching FPO PAN (AABCN1234F)
    const separateGstinRes = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${dualFpoAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        autoGenerateCode: true,
        fpoId: masterFpoId,
        name: 'Nagpur Warehouse Branch',
        officeAddress: 'MIDC Hingna, Nagpur',
        communicationAddress: 'MIDC Hingna, Nagpur',
        country: 'India',
        state: 'Maharashtra',
        district: 'Nagpur',
        pinCode: '440016',
        mobile: '9822233344',
        email: 'nagpur@narmadafpo.org',
        hasSeparateGstin: true,
        gstRegistrationType: 'Regular',
        gstin: '27AABCN1234F2Z4',
      });
    assert.equal(separateGstinRes.status, 201);
    assert.equal(separateGstinRes.body.data.branch.gstin, '27AABCN1234F2Z4');
    assert.equal(separateGstinRes.body.data.branch.stateCode, '27');

    // Source FPO record must remain untouched with original MP GSTIN
    const fpoDoc = await Fpo.findById(masterFpoId).lean();
    assert.equal(fpoDoc.gstin, '23AABCN1234F1Z5');
  });

  test('6-9. Enforces mandatory fields, 6-digit PIN, 10-digit Mobile, Official & optional Personal Email validation', async () => {
    const base = {
      strictProfileValidation: true,
      codeFormat: 'BRN',
      autoGenerateCode: true,
      fpoId: masterFpoId,
      name: 'Validation Branch',
      officeAddress: 'Office Road',
      communicationAddress: 'Comm Road',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Indore',
      pinCode: '452001',
      mobile: '9876501234',
      email: 'valid@narmadafpo.org',
    };

    // Missing mandatory officeAddress
    const missingAddr = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ ...base, officeAddress: '' });
    assert.equal(missingAddr.status, 400);

    // Invalid PIN Code (not 6 digits)
    const badPin = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ ...base, pinCode: '45201' });
    assert.equal(badPin.status, 400);

    // Invalid Mobile (not 10 digits)
    const badMobile = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ ...base, mobile: '98765' });
    assert.equal(badMobile.status, 400);

    // Missing / Invalid Official Email
    const badOfficialEmail = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ ...base, email: 'invalid-email' });
    assert.equal(badOfficialEmail.status, 400);

    // Invalid optional Personal Email
    const badPersonalEmail = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ ...base, personalEmail: 'not-an-email' });
    assert.equal(badPersonalEmail.status, 400);

    // Empty optional Personal Email should succeed
    const emptyPersonalEmail = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ ...base, personalEmail: '' });
    assert.equal(emptyPersonalEmail.status, 201);
  });

  test('10-13. Logo inheritance & override validation, Edit Branch persistence, Code immutability & FPO linkage', async () => {
    // Reject unsupported logo file type
    const badLogoMime = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        useFpoLogo: false,
        logo: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      });
    assert.equal(badLogoMime.status, 400);

    // Valid branch logo override + edit address/mobile/email
    const editRes = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Sehore Procurement Hub',
        officeAddress: 'Updated Shop 22, Mandi Road, Sehore',
        pinCode: '466002',
        mobile: '9998887776',
        useFpoLogo: false,
        logo: BRANCH_PNG_OVERRIDE_URI,
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.branch.name, 'Sehore Procurement Hub');
    assert.equal(editRes.body.data.branch.code, 'BRN-001');
    assert.equal(editRes.body.data.branch.pinCode, '466002');
    assert.equal(editRes.body.data.branch.mobile, '9998887776');
    assert.equal(editRes.body.data.branch.useFpoLogo, false);
    assert.equal(editRes.body.data.branch.effectiveLogo, BRANCH_PNG_OVERRIDE_URI);
    assert.equal(editRes.body.data.branch.fpoCode, masterFpoCode);

    // Attempt to mutate Branch Code must fail (immutability)
    const mutateCodeRes = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ code: 'BRN-999' });
    assert.equal(mutateCodeRes.status, 400);

    // Fetch single branch and revert logo to FPO default
    const revertLogoRes = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ useFpoLogo: true, logo: '' });
    assert.equal(revertLogoRes.status, 200);
    assert.equal(revertLogoRes.body.data.branch.useFpoLogo, true);
    assert.equal(revertLogoRes.body.data.branch.effectiveLogo, FPO_LOGO_URL);

    const getRes = await request(app)
      .get(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.branch.fpoCode, masterFpoCode);
    assert.equal(getRes.body.data.branch.effectiveLogo, FPO_LOGO_URL);
  });

  test('14-15. Legacy branches remain functional & unauthorized users are blocked (403)', async () => {
    const legacyGet = await request(app)
      .get(`/api/branches/${legacyBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(legacyGet.status, 200);
    assert.equal(legacyGet.body.data.branch.code, 'LEG-001');
    assert.equal(legacyGet.body.data.branch.fpoCode, fpoOneCode);

    const unauthCreate = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${unauthorizedToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        fpoId: masterFpoId,
        name: 'Unauthorized Branch',
        officeAddress: 'Addr',
        communicationAddress: 'Addr',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Indore',
        pinCode: '452001',
        mobile: '9876543210',
        email: 'u@fpo.org',
      });
    assert.equal(unauthCreate.status, 403);

    const unauthUpdate = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${unauthorizedToken}`)
      .send({ name: 'Hacked' });
    assert.equal(unauthUpdate.status, 403);

    // Company Admin assigned only to FPO1 cannot create a branch under unassigned FPO2
    const crossTenantRes = await request(app)
      .post(`/api/companies/${fpoTwoId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        strictProfileValidation: true,
        codeFormat: 'BRN',
        fpoId: fpoTwoId,
        name: 'Unassigned FPO Branch',
        officeAddress: 'Addr',
        communicationAddress: 'Addr',
        country: 'India',
        state: 'Maharashtra',
        district: 'Nashik',
        pinCode: '422001',
        mobile: '9876543210',
        email: 'x@malwafpo.org',
      });
    assert.equal(crossTenantRes.status, 403);
  });

  test('16-17. Legacy unit-wise prefix & minimal statutory payloads retain 100% backward compatibility', async () => {
    // Legacy preview without prefix=BRN still uses deriveBranchPrefix (BHO-001)
    const legacyPreview = await request(app)
      .get(`/api/companies/${fpoOneId}/branches/next-code?name=Bhopal%20Breeder%20Unit`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(legacyPreview.status, 200);
    assert.equal(legacyPreview.body.data.nextCode, 'BHO-001');

    // Legacy minimal branch creation without communicationAddress/district/mobile/email still works
    const legacyMinimal = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Bhopal Breeder Unit',
        autoGenerateCode: true,
        city: 'Bhopal',
        state: 'Madhya Pradesh',
        pinCode: '462001',
        phone: '+91 755 1234567',
        gstRegistrationType: 'Regular',
        gstin: '23AABCN1234F1Z5',
      });
    assert.equal(legacyMinimal.status, 201);
    assert.equal(legacyMinimal.body.data.branch.code, 'BHO-001');

    // Legacy GSTIN vs state mismatch still rejects with HTTP 400
    const badStateGstin = await request(app)
      .post(`/api/companies/${fpoOneId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Invalid State GST Branch',
        city: 'Indore',
        state: 'Madhya Pradesh',
        gstRegistrationType: 'Regular',
        gstin: '29AABCN1234F1Z5',
      });
    assert.equal(badStateGstin.status, 400);
  });
});

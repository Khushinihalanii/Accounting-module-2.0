import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ensureDefaultCurrencies } from '../src/services/currencyService.js';
import { setEmailSenderForTests } from '../src/services/emailService.js';
import { setPinLookupFetcherForTests } from '../src/services/pinCodeService.js';
import EmailOtp from '../src/models/EmailOtp.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Accountant Company Creation RBAC & No-Assigned-Company Isolation', () => {
  const ts = Date.now();
  let superAdminUser;
  let superAdminToken;

  let companyOneId;
  let companyTwoId;
  let companyOneAdminRoleId;
  let companyTwoAdminRoleId;
  let createdByAccountantCompanyId;

  let accountantNoCreateRoleId;
  let accountantWithCreateRoleId;
  let accountantUnassignedUserId;
  let accountantAssignedUserId;
  let accountantWithCreateUserId;

  let accountantUnassignedToken;
  let accountantAssignedToken;
  let accountantWithCreateToken;

  const sentOtps = [];
  async function verifyEmailFor(token, email) {
    const sRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ email });
    assert.equal(sRes.status, 200);
    const otp = sentOtps.filter((m) => m.to === email.toLowerCase()).pop()?.otp;
    assert.ok(otp);
    const vRes = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ email, otp });
    assert.equal(vRes.status, 200);
    return vRes.body.data.verificationToken;
  }

  function companySeedPayload(name, email, emailVerificationToken) {
    return {
      name,
      address: 'Plot 10, Industrial Area, Bhopal',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      pinCode: '462001',
      postOffice: 'Bhopal GPO',
      mobileCountryCode: '+91',
      mobile: '9876543210',
      email,
      emailVerificationToken,
      financialYearFrom: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
      currencyCode: 'INR',
      currencySymbol: '₹',
      currencyFormalName: 'Indian Rupee',
    };
  }

  before(async () => {
    await connectDB(getTestDbUri());
    await ensureDefaultRoles();
    await ensureDefaultCurrencies();
    setEmailSenderForTests(async ({ to, text }) => {
      const m = /\b(\d{6})\b/.exec(text);
      sentOtps.push({ to, otp: m ? m[1] : null });
      return { accepted: true, to };
    });
    setPinLookupFetcherForTests(async (pinCode) => {
      if (pinCode === '462001') {
        return [
          {
            Status: 'Success',
            PostOffice: [
              { Name: 'Bhopal GPO', District: 'Bhopal', Division: 'Bhopal', Region: 'Bhopal', Block: 'Huzur', State: 'Madhya Pradesh' },
            ],
          },
        ];
      }
      return [{ Status: 'Error', PostOffice: null }];
    });

    superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Platform Super Admin',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdminUser);

    // 1. Admin (Super Admin) creates two test companies (Test Case 3)
    const c1Email = `rbac1_${ts}@mpwpcl.in`;
    const c1Token = await verifyEmailFor(superAdminToken, c1Email);
    const c1Res = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(companySeedPayload(`RBAC Co One ${ts}`, c1Email, c1Token));
    assert.equal(c1Res.status, 201);
    companyOneId = c1Res.body.data.company._id;
    companyOneAdminRoleId = c1Res.body.data.companyAdminRole._id;

    const c2Email = `rbac2_${ts}@mpwpcl.in`;
    const c2Token = await verifyEmailFor(superAdminToken, c2Email);
    const c2Res = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(companySeedPayload(`RBAC Co Two ${ts}`, c2Email, c2Token));
    assert.equal(c2Res.status, 201);
    companyTwoId = c2Res.body.data.company._id;
    companyTwoAdminRoleId = c2Res.body.data.companyAdminRole._id;

    // 2. Accountant role WITHOUT companies.create
    const noCreateRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Accountant No Create ${ts}`,
        code: `ACCT_NC_${String(ts).slice(-5)}`,
        company: companyOneId,
        permissions: ['companies.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      });
    assert.equal(noCreateRoleRes.status, 201);
    accountantNoCreateRoleId = noCreateRoleRes.body.data.role._id;

    // 3. Accountant role WITH companies.create
    const withCreateRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Accountant With Create ${ts}`,
        code: `ACCT_WC_${String(ts).slice(-5)}`,
        company: companyOneId,
        permissions: ['companies.read', 'companies.create', 'ledgers.read', 'reports.read'],
      });
    assert.equal(withCreateRoleRes.status, 201);
    accountantWithCreateRoleId = withCreateRoleRes.body.data.role._id;

    // 4. Accountant WITHOUT assigned company and WITHOUT companies.create
    const unassignedUser = await User.create({
      name: 'Unassigned Accountant',
      email: `acct_unassigned_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantNoCreateRoleId],
      assignedCompanies: [],
      status: 'active',
    });
    accountantUnassignedUserId = unassignedUser._id;
    accountantUnassignedToken = generateToken(await User.findById(unassignedUser._id).populate('roles'));

    // 5. Accountant WITH two assigned companies (for switching check) and WITHOUT companies.create
    const assignedUser = await User.create({
      name: 'Assigned Accountant',
      email: `acct_assigned_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantNoCreateRoleId],
      assignedCompanies: [companyOneId, companyTwoId],
      status: 'active',
    });
    accountantAssignedUserId = assignedUser._id;
    accountantAssignedToken = generateToken(await User.findById(assignedUser._id).populate('roles'));

    // 6. Accountant WITH companies.create permission (and no initial assigned company)
    const creatorUser = await User.create({
      name: 'Creator Accountant',
      email: `acct_creator_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantWithCreateRoleId],
      assignedCompanies: [],
      status: 'active',
    });
    accountantWithCreateUserId = creatorUser._id;
    accountantWithCreateToken = generateToken(await User.findById(creatorUser._id).populate('roles'));
  });

  after(async () => {
    const userIds = [
      accountantUnassignedUserId,
      accountantAssignedUserId,
      accountantWithCreateUserId,
    ].filter(Boolean);
    const roleIds = [
      companyOneAdminRoleId,
      companyTwoAdminRoleId,
      accountantNoCreateRoleId,
      accountantWithCreateRoleId,
    ].filter(Boolean);
    const compIds = [companyOneId, companyTwoId, createdByAccountantCompanyId].filter(Boolean);

    if (createdByAccountantCompanyId) {
      await Role.deleteMany({ company: createdByAccountantCompanyId });
    }
    setEmailSenderForTests(null);
    setPinLookupFetcherForTests(null);
    await Promise.all([
      userIds.length ? User.deleteMany({ _id: { $in: userIds } }) : Promise.resolve(),
      roleIds.length ? Role.deleteMany({ _id: { $in: roleIds } }) : Promise.resolve(),
      compIds.length ? Company.deleteMany({ _id: { $in: compIds } }) : Promise.resolve(),
      EmailOtp.deleteMany({ email: { $regex: String(ts) } }),
    ]).catch(() => {});

    await disconnectDB();
  });

  test('1 & 4. Accountant without Company Creation permission & without assigned company logs in for Dashboard-only, lacks companies.create, and gets 403 on direct company APIs', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: `acct_unassigned_${ts}@fids.local`,
        password: 'Password123!',
      });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.user.permissions.includes('companies.create'), false);
    assert.equal(loginRes.body.data.user.permissions.includes('ledgers.read'), true);
    assert.equal(loginRes.body.data.user.permissions.includes('vouchers.read'), true);
    assert.equal(loginRes.body.data.user.permissions.includes('reports.read'), true);
    assert.equal(loginRes.body.data.user.moduleAccess.financial_accounting.visible, true);
    assert.equal(loginRes.body.data.user.assignedCompanies.length, 0);

    // Direct API access to create/edit/archive/provision companies returns 403 Forbidden
    const directCreate = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${accountantUnassignedToken}`)
      .send({
        name: 'Unauthorized Direct Company',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(directCreate.status, 403);

    const directUpdatePatch = await request(app)
      .patch(`/api/companies/${companyOneId}`)
      .set('Authorization', `Bearer ${accountantUnassignedToken}`)
      .send({ name: 'Tampered' });
    assert.equal(directUpdatePatch.status, 403);

    const directUpdatePut = await request(app)
      .put(`/api/companies/${companyOneId}`)
      .set('Authorization', `Bearer ${accountantUnassignedToken}`)
      .send({ name: 'Tampered' });
    assert.equal(directUpdatePut.status, 403);

    const directArchive = await request(app)
      .patch(`/api/companies/${companyOneId}/status`)
      .set('Authorization', `Bearer ${accountantUnassignedToken}`)
      .send({ status: 'archived' });
    assert.equal(directArchive.status, 403);

    // Also cannot access unassigned company's operational endpoints
    const directLedgers = await request(app)
      .get(`/api/companies/${companyOneId}/ledgers`)
      .set('Authorization', `Bearer ${accountantUnassignedToken}`);
    assert.equal(directLedgers.status, 403);
  });

  test('2. Accountant WITH Company Creation permission preserves companies.create and can create a company, while still blocked from editing/archiving', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accountantWithCreateToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.user.permissions.includes('companies.create'), true);

    const acctEmail = `acctco_${ts}@mpwpcl.in`;
    const acctEmailToken = await verifyEmailFor(accountantWithCreateToken, acctEmail);
    const createRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${accountantWithCreateToken}`)
      .send(companySeedPayload(`Accountant Created Co ${ts}`, acctEmail, acctEmailToken));
    assert.equal(createRes.status, 201);
    createdByAccountantCompanyId = createRes.body.data.company._id;

    // Newly created company is automatically assigned to the creator
    const listAfter = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${accountantWithCreateToken}`);
    assert.equal(listAfter.status, 200);
    assert.ok(
      listAfter.body.data.companies.some((c) => c._id.toString() === createdByAccountantCompanyId.toString())
    );

    // Still cannot edit or archive company
    const denyEdit = await request(app)
      .patch(`/api/companies/${createdByAccountantCompanyId}`)
      .set('Authorization', `Bearer ${accountantWithCreateToken}`)
      .send({ name: 'Illegal Edit' });
    assert.equal(denyEdit.status, 403);
  });

  test('3 & 5. Admin with Company Creation permission and multi-company assignment/switching continue working normally', async () => {
    // Super Admin sees companies.create and can list/manage companies
    const saMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saMe.status, 200);
    assert.equal(saMe.body.data.user.permissions.includes('companies.create'), true);

    // Accountant assigned to two companies can list and switch between both
    const listAssigned = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${accountantAssignedToken}`);
    assert.equal(listAssigned.status, 200);
    const ids = listAssigned.body.data.companies.map((c) => c._id.toString());
    assert.ok(ids.includes(companyOneId.toString()));
    assert.ok(ids.includes(companyTwoId.toString()));

    const switchOne = await request(app)
      .get(`/api/companies/${companyOneId}`)
      .set('Authorization', `Bearer ${accountantAssignedToken}`)
      .set('X-Company-Id', companyOneId.toString());
    assert.equal(switchOne.status, 200);

    const switchTwo = await request(app)
      .get(`/api/companies/${companyTwoId}`)
      .set('Authorization', `Bearer ${accountantAssignedToken}`)
      .set('X-Company-Id', companyTwoId.toString());
    assert.equal(switchTwo.status, 200);

    // Assigned Accountant without companies.create retains Accounting & Reports access
    const ledgersRes = await request(app)
      .get(`/api/companies/${companyOneId}/ledgers`)
      .set('Authorization', `Bearer ${accountantAssignedToken}`);
    assert.equal(ledgersRes.status, 200);

    const bsRes = await request(app)
      .get(`/api/companies/${companyOneId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${accountantAssignedToken}`);
    assert.equal(bsRes.status, 200);

    // Assigned Accountant without companies.create still gets 403 on POST /api/companies
    const denyAssignedCreate = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${accountantAssignedToken}`)
      .send({
        name: 'Denied Assigned Accountant Co',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(denyAssignedCreate.status, 403);
  });
});

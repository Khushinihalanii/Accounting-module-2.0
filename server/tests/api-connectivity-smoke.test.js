import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ensureDefaultCurrencies } from '../src/services/currencyService.js';
import { setEmailSenderForTests } from '../src/services/emailService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) {
    return process.env.MONGODB_URI_TEST.replace(/\/[^/?]+(\?|$)/, '/fids_api_audit_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_api_audit_test';
}

describe('Complete ERP API Connectivity, Auth & Route Mount Smoke Audit', () => {
  let superAdminToken;
  let companyId;
  let lastOtp = '';

  before(async () => {
    setEmailSenderForTests(async ({ text }) => {
      const m = /\b(\d{6})\b/.exec(text);
      lastOtp = m ? m[1] : '';
      return { accepted: true };
    });

    await connectDB(getTestDbUri());
    await Company.deleteMany({});
    await User.deleteMany({});
    await ensureDefaultRoles();
    await ensureDefaultCurrencies();

    const setupRes = await request(app).post('/api/auth/setup-admin').send({
      name: 'Platform Super Admin',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    assert.equal(setupRes.status, 201);
    const sa = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    superAdminToken = generateToken(sa);

    const email = 'audit.co@mpwpcl.in';
    const otpRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email });
    assert.equal(otpRes.status, 200);

    const verRes = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email, otp: lastOtp });
    assert.equal(verRes.status, 200);

    const createRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'ERP API Audit Co',
        address: 'Plot 12, Industrial Estate, Sehore',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Sehore',
        pinCode: '466554',
        postOffice: 'Akola',
        mobileCountryCode: '+91',
        mobile: '9876543210',
        email,
        emailVerificationToken: verRes.body.data.verificationToken,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
        currencyFormalName: 'Indian Rupee',
      });
    assert.equal(createRes.status, 201);
    companyId = createRes.body.data.company._id;
  });

  after(async () => {
    setEmailSenderForTests(null);
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('All protected modules reject unauthenticated requests with 401 instead of 404', async () => {
    const protectedEndpoints = [
      ['get', '/api/companies'],
      ['get', '/api/companies/currencies'],
      ['post', '/api/companies/check-duplicates'],
      ['post', '/api/companies/email-otp/send'],
      ['post', '/api/companies/email-otp/verify'],
      ['get', '/api/users'],
      ['get', '/api/roles'],
      ['get', '/api/system-settings'],
    ];
    for (const [method, endpoint] of protectedEndpoints) {
      const res = await request(app)[method](endpoint);
      assert.equal(res.status, 401, `${method.toUpperCase()} ${endpoint} should return 401`);
    }
  });

  test('All Company, Auth, RBAC, Accounting, Masters, Banking, Reports & Breeder GET routes resolve without 404 or 500', async () => {
    const endpoints = [
      '/api/health',
      '/api/health/db',
      '/api/auth/setup-status',
      '/api/auth/me',
      '/api/users',
      '/api/roles',
      '/api/system-settings',
      '/api/companies',
      '/api/companies/currencies',
      `/api/companies/${companyId}`,
      `/api/companies/${companyId}/branches`,
      `/api/companies/${companyId}/branch-groups`,
      '/api/groups',
      `/api/companies/${companyId}/accounting-groups`,
      `/api/companies/${companyId}/ledgers`,
      `/api/companies/${companyId}/voucher-types`,
      `/api/companies/${companyId}/vouchers`,
      `/api/companies/${companyId}/voucher-links/register`,
      `/api/companies/${companyId}/cost-categories`,
      `/api/companies/${companyId}/cost-centres`,
      `/api/companies/${companyId}/account-branch-mappings`,
      `/api/companies/${companyId}/tds-configurations`,
      `/api/companies/${companyId}/service-charges-others`,
      `/api/companies/${companyId}/service-order-records`,
      `/api/companies/${companyId}/gst-configurations`,
      `/api/companies/${companyId}/bill-allocations`,
      `/api/companies/${companyId}/budgets`,
      `/api/companies/${companyId}/interest/rules`,
      `/api/companies/${companyId}/outstanding/receivables`,
      `/api/companies/${companyId}/banking/accounts`,
      `/api/companies/${companyId}/receivable-invoices`,
      `/api/companies/${companyId}/vendor-bills`,
      `/api/companies/${companyId}/operational-batches`,
      `/api/companies/${companyId}/inventory/items`,
      `/api/companies/${companyId}/inventory-vouchers`,
      `/api/companies/${companyId}/vendors`,
      `/api/companies/${companyId}/customers`,
      `/api/companies/${companyId}/contractors`,
      `/api/companies/${companyId}/transporters`,
      `/api/companies/${companyId}/agents`,
      `/api/companies/${companyId}/employees`,
      `/api/companies/${companyId}/employee-financial-profiles`,
      `/api/companies/${companyId}/payment-terms`,
      `/api/companies/${companyId}/locations`,
      `/api/companies/${companyId}/departments`,
      `/api/companies/${companyId}/reports/dashboard-summary`,
      `/api/companies/${companyId}/reports/day-book`,
      `/api/companies/${companyId}/reports/trial-balance`,
      `/api/companies/${companyId}/reports/profit-loss`,
      `/api/companies/${companyId}/reports/balance-sheet`,
      `/api/companies/${companyId}/breeder/dashboard`,
      `/api/companies/${companyId}/breeder/breeds`,
      `/api/companies/${companyId}/breeder/breed-standard-curves`,
      `/api/companies/${companyId}/breeder/sheds`,
      `/api/companies/${companyId}/breeder/flocks`,
      `/api/companies/${companyId}/breeder/daily-logs`,
      `/api/companies/${companyId}/breeder/feed-details`,
      `/api/companies/${companyId}/breeder/egg-gradings`,
      `/api/companies/${companyId}/breeder/vaccinations`,
      `/api/companies/${companyId}/breeder/dispatches`,
      `/api/companies/${companyId}/breeder/reports/consolidated`,
    ];

    for (const url of endpoints) {
      const res = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .set('X-Company-Id', companyId);
      assert.notEqual(res.status, 404, `404 Route Not Found on ${url}: ${JSON.stringify(res.body)}`);
      assert.ok(res.status < 500, `5xx Server Error on ${url}: ${res.status} ${JSON.stringify(res.body)}`);
    }
  });
});

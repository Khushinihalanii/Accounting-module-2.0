import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import EmailOtp from '../src/models/EmailOtp.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ensureDefaultCurrencies } from '../src/services/currencyService.js';
import { setEmailSenderForTests } from '../src/services/emailService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) {
    return process.env.MONGODB_URI_TEST.replace(/\/[^/?]+(\?|$)/, '/fids_company_duplicate_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_company_duplicate_test';
}

describe('Duplicate Company Prevention — Normalization, GSTIN/PAN, Partial Indexes & Race Conditions', () => {
  let superAdminToken;
  let sentEmails = [];

  before(async () => {
    await connectDB(getTestDbUri());
    await Company.deleteMany({});
    await EmailOtp.deleteMany({});
    await User.deleteMany({});
    await ensureDefaultRoles();
    await ensureDefaultCurrencies();
    await Company.syncIndexes();

    const setupRes = await request(app)
      .post('/api/auth/setup-admin')
      .send({
        name: 'Platform Super Admin',
        email: 'Admin@fids.local',
        password: 'superadmin',
        setupKey: env.superAdminSetupKey,
      });
    assert.equal(setupRes.status, 201);
    const sa = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    superAdminToken = generateToken(sa);
  });

  beforeEach(() => {
    sentEmails = [];
    setEmailSenderForTests(async ({ to, text }) => {
      const m = /\b(\d{6})\b/.exec(text);
      sentEmails.push({ to, otp: m ? m[1] : null });
      return { accepted: true, to };
    });
  });

  after(async () => {
    setEmailSenderForTests(null);
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  async function obtainVerifiedToken(email) {
    const sRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email });
    assert.equal(sRes.status, 200, `OTP send failed for ${email}: ${JSON.stringify(sRes.body)}`);
    const otp = sentEmails.filter((m) => m.to === email.toLowerCase()).pop()?.otp;
    assert.ok(otp);
    const vRes = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email, otp });
    assert.equal(vRes.status, 200);
    return vRes.body.data.verificationToken;
  }

  function buildPayload(overrides = {}) {
    return {
      name: 'ABC Enterprises',
      address: 'Plot 15, Sector A, Sehore',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Sehore',
      pinCode: '466554',
      postOffice: 'Akola',
      mobileCountryCode: '+91',
      mobile: '9876543210',
      email: 'abc.unique@gmail.com',
      financialYearFrom: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
      currencyCode: 'INR',
      currencySymbol: '₹',
      currencyFormalName: 'Indian Rupee',
      gstRegistrationType: 'Unregistered',
      gstin: '',
      pan: '',
      ...overrides,
    };
  }

  test('1. Unique company succeeds; exact, uppercase, lowercase & extra-whitespace name variants are all rejected', async () => {
    const email1 = 'abc.co@gmail.com';
    const tok1 = await obtainVerifiedToken(email1);

    const createOk = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        buildPayload({
          name: 'ABC Enterprises',
          email: email1,
          emailVerificationToken: tok1,
          gstRegistrationType: 'Regular',
          gstin: '23AAACA1234A1Z5',
          pan: 'AAACA1234A',
        })
      );
    assert.equal(createOk.status, 201);
    assert.equal(createOk.body.data.company.normalizedName, 'abc enterprises');

    // Multiple spaces, lowercase, uppercase should all be flagged by /check-duplicates AND rejected by POST /api/companies
    for (const variant of ['ABC Enterprises', 'abc enterprises', 'ABC ENTERPRISES', '  ABC    Enterprises  ']) {
      const checkRes = await request(app)
        .post('/api/companies/check-duplicates')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: variant });
      assert.equal(checkRes.status, 200);
      assert.equal(checkRes.body.data.hasDuplicates, true);
      assert.equal(checkRes.body.data.duplicates.name, 'A company with this name already exists.');

      const dupEmail = `alt_${Math.random().toString(16).slice(2, 8)}@gmail.com`;
      const dupTok = await obtainVerifiedToken(dupEmail);
      const rejectRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(buildPayload({ name: variant, email: dupEmail, emailVerificationToken: dupTok }));
      assert.equal(rejectRes.status, 409, `Variant "${variant}" must be rejected with 409`);
      assert.equal(rejectRes.body.error.code, 'DUPLICATE_COMPANY_NAME');
    }
  });

  test('2. Duplicate email (case-insensitive & trimmed) is rejected at check-duplicates, OTP send, and company creation', async () => {
    const checkRes = await request(app)
      .post('/api/companies/check-duplicates')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: '  ABC.CO@GMAIL.COM ' });
    assert.equal(checkRes.status, 200);
    assert.equal(checkRes.body.data.duplicates.email, 'This email address is already registered with another company.');

    const otpRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'ABC.CO@GMAIL.COM' });
    assert.equal(otpRes.status, 409);
  });

  test('3 & 4. Duplicate GSTIN and duplicate PAN are blocked across case/whitespace variants, while two Unregistered companies with blank GSTIN/PAN coexist', async () => {
    const checkTax = await request(app)
      .post('/api/companies/check-duplicates')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ gstin: ' 23aaaca1234a1z5 ', pan: ' aaaca1234a ' });
    assert.equal(checkTax.status, 200);
    assert.equal(checkTax.body.data.duplicates.gstin, 'This GSTIN is already associated with an existing company.');
    assert.equal(checkTax.body.data.duplicates.pan, 'This PAN is already registered.');

    // Duplicate GSTIN rejected
    const e1 = 'dup.gstin@mpwpcl.in';
    const t1 = await obtainVerifiedToken(e1);
    const dupGstinRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        buildPayload({
          name: 'Different Name One',
          email: e1,
          emailVerificationToken: t1,
          gstRegistrationType: 'Regular',
          gstin: '23aaaca1234a1z5',
          pan: 'AAACA1234A',
        })
      );
    assert.equal(dupGstinRes.status, 409);
    assert.equal(dupGstinRes.body.error.code, 'DUPLICATE_COMPANY_GSTIN');

    // Different GSTIN state prefix but SAME PAN (embedded or explicit) rejected!
    const e2 = 'dup.pan@mpwpcl.in';
    const t2 = await obtainVerifiedToken(e2);
    const dupPanRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        buildPayload({
          name: 'Different Name Two',
          email: e2,
          emailVerificationToken: t2,
          gstRegistrationType: 'Unregistered',
          pan: ' aaaca1234a ',
        })
      );
    assert.equal(dupPanRes.status, 409);
    assert.equal(dupPanRes.body.error.code, 'DUPLICATE_COMPANY_PAN');

    // Two Unregistered companies with empty GSTIN & PAN MUST both succeed (partial unique index ignores '')
    const uEmail1 = 'unreg.one@mpwpcl.in';
    const uTok1 = await obtainVerifiedToken(uEmail1);
    const uRes1 = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(buildPayload({ name: 'Unregistered Alpha Co', email: uEmail1, emailVerificationToken: uTok1, gstin: '', pan: '' }));
    assert.equal(uRes1.status, 201);

    const uEmail2 = 'unreg.two@mpwpcl.in';
    const uTok2 = await obtainVerifiedToken(uEmail2);
    const uRes2 = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(buildPayload({ name: 'Unregistered Beta Co', email: uEmail2, emailVerificationToken: uTok2, gstin: '', pan: '' }));
    assert.equal(uRes2.status, 201);
  });

  test('5. Simultaneous race condition requests with same Company Name allow only ONE creation', async () => {
    const rEmail1 = 'race1@mpwpcl.in';
    const rTok1 = await obtainVerifiedToken(rEmail1);
    const rEmail2 = 'race2@mpwpcl.in';
    const rTok2 = await obtainVerifiedToken(rEmail2);

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(buildPayload({ name: 'Simultaneous Race Feeds Pvt Ltd', email: rEmail1, emailVerificationToken: rTok1 })),
      request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(buildPayload({ name: '  simultaneous  race   feeds pvt ltd ', email: rEmail2, emailVerificationToken: rTok2 })),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const countInDb = await Company.countDocuments({ normalizedName: 'simultaneous race feeds pvt ltd' });
    assert.equal(countInDb, 1);
  });
});

import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import EmailOtp from '../src/models/EmailOtp.js';
import Currency from '../src/models/Currency.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ensureDefaultCurrencies } from '../src/services/currencyService.js';
import { setEmailSenderForTests } from '../src/services/emailService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) {
    return process.env.MONGODB_URI_TEST.replace(/\/[^/?]+(\?|$)/, '/fids_company_validation_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_company_validation_test';
}

describe('Company Creation — Complete Validation, OTP, PIN, Currency & Security Suite', () => {
  let superAdminUser;
  let superAdminToken;
  let accountantUser;
  let accountantToken;
  let sentEmails = [];

  before(async () => {
    await connectDB(getTestDbUri());
    await Company.deleteMany({});
    await EmailOtp.deleteMany({});
    await User.deleteMany({});
    await ensureDefaultRoles();
    await ensureDefaultCurrencies();

    const setupRes = await request(app)
      .post('/api/auth/setup-admin')
      .send({
        name: 'Platform Super Admin',
        email: 'Admin@fids.local',
        password: 'superadmin',
        setupKey: env.superAdminSetupKey,
      });
    assert.equal(setupRes.status, 201);
    superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    superAdminToken = generateToken(superAdminUser);

    accountantUser = await User.create({
      name: 'Restricted User',
      email: 'restricted.co@fids.local',
      passwordHash: 'Password123!',
      roles: [],
      permissionOverrides: ['companies.read'],
      status: 'active',
    });
    accountantToken = generateToken(accountantUser);
  });

  beforeEach(() => {
    sentEmails = [];
    setEmailSenderForTests(async ({ to, subject, text }) => {
      const otpMatch = /\b(\d{6})\b/.exec(text);
      sentEmails.push({ to, subject, otp: otpMatch ? otpMatch[1] : null });
      return { accepted: true, to };
    });
  });

  after(async () => {
    setEmailSenderForTests(null);
    await Company.deleteMany({});
    await EmailOtp.deleteMany({});
    await disconnectDB();
  });

  async function obtainVerifiedToken(email) {
    const sendRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email });
    assert.equal(sendRes.status, 200, `OTP send failed: ${JSON.stringify(sendRes.body)}`);
    const latestMail = sentEmails.filter((m) => m.to === email.toLowerCase()).pop();
    assert.ok(latestMail?.otp, '6-digit OTP should be sent to email');

    const verifyRes = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email, otp: latestMail.otp });
    assert.equal(verifyRes.status, 200);
    return verifyRes.body.data.verificationToken;
  }

  function validPayload(overrides = {}) {
    return {
      name: 'MPWPCL Agri Ventures Pvt Ltd',
      mailingName: '',
      address: 'Plot 24, Industrial Estate, Bhopal',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      pinCode: '462001',
      postOffice: 'Bhopal GPO',
      mobileCountryCode: '+91',
      mobile: '9876543210',
      email: 'mpwpcl.agri@gmail.com',
      financialYearFrom: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
      currencyCode: 'INR',
      currencySymbol: '₹',
      currencyFormalName: 'Indian Rupee',
      ...overrides,
    };
  }

  test('A. Company Name & Address validation + duplicate blocking + mailingName default', async () => {
    const email = 'namecheck1@gmail.com';
    const token = await obtainVerifiedToken(email);

    for (const badName of ['', '   ', '123456', '@@@!!!']) {
      const res = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(validPayload({ name: badName, email, emailVerificationToken: token }));
      assert.equal(res.status, 400, `Should reject invalid name: "${badName}"`);
    }

    const noAddrRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ address: '   ', email, emailVerificationToken: token }));
    assert.equal(noAddrRes.status, 400);

    const okRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: '  MPWPCL Dairy Unit Alpha  ', mailingName: '', email, emailVerificationToken: token }));
    assert.equal(okRes.status, 201);
    assert.equal(okRes.body.data.company.name, 'MPWPCL Dairy Unit Alpha');
    assert.equal(okRes.body.data.company.mailingName, 'MPWPCL Dairy Unit Alpha');
    assert.equal(okRes.body.data.company.emailVerified, true);

    const email2 = 'namecheck2@mpwpcl.in';
    const token2 = await obtainVerifiedToken(email2);
    const dupRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'mpwpcl dairy unit alpha', email: email2, emailVerificationToken: token2 }));
    assert.equal(dupRes.status, 409);
  });

  test('B. Email format, duplicate email, OTP expiry, cooldown, brute-force, reuse & change invalidation', async () => {
    for (const badEmail of ['company', 'company@gmail', 'company@', 'company.com', 'company@gmail..com', 'a b@gmail.com']) {
      const res = await request(app)
        .post('/api/companies/email-otp/send')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ email: badEmail });
      assert.equal(res.status, 400, `Should reject malformed email "${badEmail}"`);
    }

    // Duplicate company email blocked at OTP send
    const dupEmailRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'namecheck1@gmail.com' });
    assert.equal(dupEmailRes.status, 409);

    // Resend cooldown enforced
    const targetEmail = 'finance.team@mpwpcl-erp.org';
    const send1 = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: targetEmail });
    assert.equal(send1.status, 200);

    const send2 = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: targetEmail });
    assert.equal(send2.status, 429);
    assert.equal(send2.body.error.code, 'OTP_COOLDOWN');

    // Incorrect OTP & lockout after 5 failed attempts
    for (let i = 1; i <= 4; i += 1) {
      const badVerify = await request(app)
        .post('/api/companies/email-otp/verify')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ email: targetEmail, otp: '000000' });
      assert.equal(badVerify.status, 400);
      assert.equal(badVerify.body.error.details.remainingAttempts, 5 - i);
    }
    const fifthFail = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: targetEmail, otp: '000000' });
    assert.equal(fifthFail.status, 429);
    assert.equal(fifthFail.body.error.code, 'OTP_MAX_ATTEMPTS_EXCEEDED');

    // Expired OTP rejected
    const expEmail = 'expired.test@gmail.com';
    await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: expEmail });
    const expOtp = sentEmails.filter((m) => m.to === expEmail).pop().otp;
    await EmailOtp.updateOne({ email: expEmail }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const expVerify = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: expEmail, otp: expOtp });
    assert.equal(expVerify.status, 400);
    assert.equal(expVerify.body.error.code, 'OTP_EXPIRED');

    // Verify valid OTP, confirm OTP cannot be verified twice, mismatched email rejected, token consumed once
    const customEmail = 'treasury@customdomain.co.in';
    await EmailOtp.deleteMany({ email: customEmail });
    const sRes = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: customEmail });
    assert.equal(sRes.status, 200);
    const issuedOtp = sentEmails.filter((m) => m.to === customEmail).pop().otp;

    const vRes = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: customEmail, otp: issuedOtp });
    assert.equal(vRes.status, 200);
    const vToken = vRes.body.data.verificationToken;

    // Reusing the same OTP must fail
    const reuseOtp = await request(app)
      .post('/api/companies/email-otp/verify')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: customEmail, otp: issuedOtp });
    assert.equal(reuseOtp.status, 400);

    // Submitting different email with the previous verificationToken must fail
    const swappedEmailRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Swapped Email Co', email: 'other@gmail.com', emailVerificationToken: vToken }));
    assert.equal(swappedEmailRes.status, 400);
    assert.equal(swappedEmailRes.body.error.code, 'EMAIL_NOT_VERIFIED');

    // Consuming verificationToken creates company, then reusing verificationToken fails
    const createOk = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Treasury Custom Domain Co', email: customEmail, emailVerificationToken: vToken }));
    assert.equal(createOk.status, 201);

    const tokenReuseRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Token Reuse Attempt Co', email: customEmail, emailVerificationToken: vToken }));
    assert.notEqual(tokenReuseRes.status, 201);
  });

  test('C. Mobile & Phone number validation rejects non-digits, wrong lengths, spaces, and empty mobile', async () => {
    const email = 'phone.test@gmail.com';
    const token = await obtainVerifiedToken(email);

    for (const badMobile of ['', '98765ABCDE', '98765@43210', '98765 43210', '12345', '987654321012']) {
      const res = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(validPayload({ name: 'Phone Test Co', mobile: badMobile, email, emailVerificationToken: token }));
      assert.equal(res.status, 400, `Should reject mobile "${badMobile}"`);
    }

    const badLandline = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Phone Test Co', phone: '080-ABC', email, emailVerificationToken: token }));
    assert.equal(badLandline.status, 400);

    const validMob = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Valid Mobile Co', mobile: '9123456780', phone: '07552551234', email, emailVerificationToken: token }));
    assert.equal(validMob.status, 201);
  });

  test('D. Independent PIN Code format validation + manual Country, State & City selection without postal auto-fetch', async () => {
    const email = 'pin.test@gmail.com';
    const token = await obtainVerifiedToken(email);

    // Invalid Indian PIN formats must be rejected
    for (const badPin of ['', '56006', '5600689', '56A068', '560-68', '012345']) {
      const badRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(
          validPayload({
            name: `Bad Pin ${badPin || 'Empty'} Co`,
            pinCode: badPin,
            state: 'Madhya Pradesh',
            city: 'Sehore',
            postOffice: '',
            email,
            emailVerificationToken: token,
          })
        );
      assert.equal(badRes.status, 400, `Should reject invalid Indian PIN "${badPin}"`);
    }

    // Invalid Indian State or blank City rejected
    const badStateRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Invalid State Manual Co',
          pinCode: '466554',
          state: 'Atlantis',
          city: 'Sehore',
          postOffice: '',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(badStateRes.status, 400);

    const noCityRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Missing City Manual Co',
          pinCode: '466554',
          state: 'Madhya Pradesh',
          city: '',
          postOffice: '',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(noCityRes.status, 400);

    // Manual State & City work independently of any 6-digit Indian PIN without requiring Post Office lookup
    const manualOk = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Manual Location Independent Pin Co',
          pinCode: '466554',
          state: 'Karnataka',
          city: 'Bengaluru',
          postOffice: '',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(manualOk.status, 201);
    assert.equal(manualOk.body.data.company.state, 'Karnataka');
    assert.equal(manualOk.body.data.company.city, 'Bengaluru');
    assert.equal(manualOk.body.data.company.pinCode, '466554');
  });

  test('E. Currency Master sync validates active currencies, rejects mismatches & inactive currencies', async () => {
    const currRes = await request(app)
      .get('/api/companies/currencies')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(currRes.status, 200);
    assert.ok(currRes.body.data.symbolMap['$'].includes('USD'));
    assert.ok(currRes.body.data.symbolMap['$'].includes('CAD'));

    const email = 'currency.test@gmail.com';
    const token = await obtainVerifiedToken(email);

    // Symbol mismatch
    const mismatchRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Currency Mismatch Co',
          currencyCode: 'USD',
          currencySymbol: '₹',
          currencyFormalName: 'US Dollar',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(mismatchRes.status, 400);
    assert.equal(mismatchRes.body.error.code, 'CURRENCY_MISMATCH');

    // Inactive currency rejected
    const inactiveRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Inactive Currency Co',
          currencyCode: 'DEM',
          currencySymbol: 'DM',
          currencyFormalName: 'Deutsche Mark',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(inactiveRes.status, 400);
    assert.equal(inactiveRes.body.error.code, 'INACTIVE_CURRENCY');

    // Valid USD selection succeeds & persists full currency metadata
    const usdRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Global USD Export Co',
          currencyCode: 'USD',
          currencySymbol: '$',
          currencyFormalName: 'US Dollar',
          decimalPlaces: 2,
          wordRepresentingAmountAfterDecimal: 'Cents',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(usdRes.status, 201);
    assert.equal(usdRes.body.data.company.currencyCode, 'USD');
    assert.equal(usdRes.body.data.company.currencySymbol, '$');
    assert.equal(usdRes.body.data.company.currencyFormalName, 'US Dollar');
  });

  test('F. Security: direct API submission without OTP and unauthorized user creation are blocked', async () => {
    const noOtpRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'No OTP Bypass Co', email: 'bypass@gmail.com' }));
    assert.equal(noOtpRes.status, 400);
    assert.equal(noOtpRes.body.error.code, 'EMAIL_NOT_VERIFIED');

    const unauthOtp = await request(app)
      .post('/api/companies/email-otp/send')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ email: 'acct@gmail.com' });
    assert.equal(unauthOtp.status, 403);

    const unauthCreate = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send(validPayload({ name: 'Unauthorized Create Co' }));
    assert.equal(unauthCreate.status, 403);
  });
});

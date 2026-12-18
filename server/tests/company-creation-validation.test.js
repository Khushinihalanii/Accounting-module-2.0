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
import { setPinLookupFetcherForTests } from '../src/services/pinCodeService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) {
    return process.env.MONGODB_URI_TEST.replace(/\/[^/?]+(\?|$)/, '/fids_company_validation_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_company_validation_test';
}

const POSTAL_FIXTURES = {
  '560068': [
    {
      Status: 'Success',
      PostOffice: [
        {
          Name: 'Bommanahalli',
          BranchType: 'Sub Post Office',
          DeliveryStatus: 'Delivery',
          District: 'Bengaluru',
          Division: 'Bengaluru South',
          Region: 'Bengaluru HQ',
          Block: 'Bengaluru South',
          State: 'Karnataka',
        },
        {
          Name: 'Madiwala',
          BranchType: 'Sub Post Office',
          DeliveryStatus: 'Delivery',
          District: 'Bengaluru',
          Division: 'Bengaluru South',
          Region: 'Bengaluru HQ',
          Block: 'Bengaluru South',
          State: 'Karnataka',
        },
      ],
    },
  ],
  '462001': [
    {
      Status: 'Success',
      PostOffice: [
        {
          Name: 'Bhopal GPO',
          BranchType: 'Head Post Office',
          DeliveryStatus: 'Delivery',
          District: 'Bhopal',
          Division: 'Bhopal',
          Region: 'Bhopal',
          Block: 'Huzur',
          State: 'Madhya Pradesh',
        },
      ],
    },
  ],
  '466554': [
    {
      Status: 'Success',
      PostOffice: [
        {
          Name: 'Akola',
          BranchType: 'Branch Post Office',
          DeliveryStatus: 'Delivery',
          District: 'Sehore',
          Division: 'Sehore',
          Region: 'Indore',
          Block: 'Shahganj',
          State: 'Madhya Pradesh',
        },
        {
          Name: 'Shahganj (Sehore)',
          BranchType: 'Sub Post Office',
          DeliveryStatus: 'Delivery',
          District: 'Sehore',
          Division: 'Sehore',
          Region: 'Indore',
          Block: 'Budni',
          State: 'Madhya Pradesh',
        },
      ],
    },
  ],
};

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
    setPinLookupFetcherForTests(async (pinCode) => {
      if (POSTAL_FIXTURES[pinCode]) return POSTAL_FIXTURES[pinCode];
      return [{ Status: 'Error', Message: 'No records found', PostOffice: null }];
    });
  });

  after(async () => {
    setEmailSenderForTests(null);
    setPinLookupFetcherForTests(null);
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

  test('D. PIN Code lookup, multi-post-office selection, mismatch guard & postal API failure handling', async () => {
    const lookupOk = await request(app)
      .get('/api/companies/pincode/560068')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(lookupOk.status, 200);
    assert.equal(lookupOk.body.data.state, 'Karnataka');
    assert.equal(lookupOk.body.data.district, 'Bengaluru');
    assert.equal(lookupOk.body.data.postOffices.length, 2);

    const badLookup = await request(app)
      .get('/api/companies/pincode/999999')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(badLookup.status, 400);

    const email = 'pin.test@gmail.com';
    const token = await obtainVerifiedToken(email);

    // Mismatched state/city rejected
    const mismatchRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Pin Mismatch Co',
          pinCode: '560068',
          state: 'Maharashtra',
          city: 'Mumbai',
          postOffice: 'Bommanahalli',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(mismatchRes.status, 400);
    assert.equal(mismatchRes.body.error.code, 'PIN_LOCATION_MISMATCH');

    // Multiple post offices require postOffice selection
    const missingPo = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Missing Post Office Co',
          pinCode: '560068',
          state: 'Karnataka',
          city: 'Bengaluru',
          postOffice: '',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(missingPo.status, 400);
    assert.equal(missingPo.body.error.code, 'POST_OFFICE_REQUIRED');

    // Lookup 466554 returns Madhya Pradesh / Sehore cleanly
    const lookup466554 = await request(app)
      .get('/api/companies/pincode/466554')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(lookup466554.status, 200);
    assert.equal(lookup466554.body.data.state, 'Madhya Pradesh');
    assert.equal(lookup466554.body.data.district, 'Sehore');
    assert.equal(lookup466554.body.data.postOffices.length, 2);

    // Postal API failure returns 503 on /pincode lookup, while createCompany allows valid manual State + City fallback
    setPinLookupFetcherForTests(async () => {
      throw new Error('Network unreachable');
    });
    const outageRes = await request(app)
      .get('/api/companies/pincode/560068')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(outageRes.status, 503);

    // During outage: invalid PIN format or invalid Indian State still rejected
    const outageBadPin = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Outage Bad Pin Co',
          pinCode: '012345',
          state: 'Madhya Pradesh',
          city: 'Sehore',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(outageBadPin.status, 400);

    const outageBadState = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Outage Bad State Co',
          pinCode: '466554',
          state: 'Atlantis',
          city: 'Sehore',
          postOffice: '',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(outageBadState.status, 400);

    // During outage: valid 6-digit PIN + official Indian State + City/District succeeds via fallback
    const outageFallbackOk = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Sehore Outage Fallback Co',
          pinCode: '466554',
          state: 'Madhya Pradesh',
          city: 'Sehore',
          postOffice: '',
          email,
          emailVerificationToken: token,
        })
      );
    assert.equal(outageFallbackOk.status, 201);
    assert.equal(outageFallbackOk.body.data.company.state, 'Madhya Pradesh');
    assert.equal(outageFallbackOk.body.data.company.city, 'Sehore');

    // Restore fixture and succeed with valid multi-PO selection
    setPinLookupFetcherForTests(async (pinCode) => POSTAL_FIXTURES[pinCode] || [{ Status: 'Error' }]);
    const emailPo = 'pin.multi.po@gmail.com';
    const tokenPo = await obtainVerifiedToken(emailPo);
    const okPinCo = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(
        validPayload({
          name: 'Bengaluru Verified Pin Co',
          pinCode: '560068',
          state: 'Karnataka',
          city: 'Bengaluru',
          postOffice: 'Madiwala',
          email: emailPo,
          emailVerificationToken: tokenPo,
        })
      );
    assert.equal(okPinCo.status, 201);
    assert.equal(okPinCo.body.data.company.postOffice, 'Madiwala');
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

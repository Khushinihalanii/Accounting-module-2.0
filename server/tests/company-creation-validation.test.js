import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import Currency from '../src/models/Currency.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ensureDefaultCurrencies } from '../src/services/currencyService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) {
    return process.env.MONGODB_URI_TEST.replace(/\/[^/?]+(\?|$)/, '/fids_company_validation_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_company_validation_test';
}

describe('Company Creation — Complete Validation, PIN, Currency & Security Suite', () => {
  let superAdminUser;
  let superAdminToken;
  let accountantUser;
  let accountantToken;

  before(async () => {
    await connectDB(getTestDbUri());
    await Company.deleteMany({});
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

  after(async () => {
    await Company.deleteMany({});
    await disconnectDB();
  });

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

    for (const badName of ['', '   ', '123456', '@@@!!!']) {
      const res = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(validPayload({ name: badName, email }));
      assert.equal(res.status, 400, `Should reject invalid name: "${badName}"`);
    }

    const noAddrRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ address: '   ', email }));
    assert.equal(noAddrRes.status, 400);

    const okRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: '  MPWPCL Dairy Unit Alpha  ', mailingName: '', email }));
    assert.equal(okRes.status, 201);
    assert.equal(okRes.body.data.company.name, 'MPWPCL Dairy Unit Alpha');
    assert.equal(okRes.body.data.company.mailingName, 'MPWPCL Dairy Unit Alpha');
    assert.equal(okRes.body.data.company.emailVerified, false);

    const email2 = 'namecheck2@mpwpcl.in';
    const dupRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'mpwpcl dairy unit alpha', email: email2 }));
    assert.equal(dupRes.status, 409);
  });

  test('B. Email is mandatory, strictly formatted and unique; no OTP is needed & custom domains are accepted', async () => {
    for (const badEmail of ['', '   ', 'company', 'company@gmail', 'company@', 'company.com', 'company@gmail..com', 'a b@gmail.com']) {
      const res = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(validPayload({ name: 'Bad Email Co', email: badEmail }));
      assert.equal(res.status, 400, `Should reject malformed email "${badEmail}"`);
    }

    const dupEmailRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Duplicate Email Co', email: 'NAMECHECK1@gmail.com' }));
    assert.equal(dupEmailRes.status, 409);
    assert.equal(dupEmailRes.body.error.code, 'DUPLICATE_COMPANY_EMAIL');

    const createOk = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Treasury Custom Domain Co', email: 'Treasury@customdomain.co.in' }));
    assert.equal(createOk.status, 201);
    assert.equal(createOk.body.data.company.email, 'treasury@customdomain.co.in');
  });

  test('C. Mobile & Phone number validation rejects non-digits, wrong lengths, spaces, and empty mobile', async () => {
    const email = 'phone.test@gmail.com';

    for (const badMobile of ['', '98765ABCDE', '98765@43210', '98765 43210', '12345', '987654321012']) {
      const res = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(validPayload({ name: 'Phone Test Co', mobile: badMobile, email }));
      assert.equal(res.status, 400, `Should reject mobile "${badMobile}"`);
    }

    const badLandline = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Phone Test Co', phone: '080-ABC', email }));
    assert.equal(badLandline.status, 400);

    const validMob = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Valid Mobile Co', mobile: '9123456780', phone: '07552551234', email }));
    assert.equal(validMob.status, 201);
  });

  test('D. Independent PIN Code format validation + manual Country, State & City selection without postal auto-fetch', async () => {
    const email = 'pin.test@gmail.com';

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
        })
      );
    assert.equal(usdRes.status, 201);
    assert.equal(usdRes.body.data.company.currencyCode, 'USD');
    assert.equal(usdRes.body.data.company.currencySymbol, '$');
    assert.equal(usdRes.body.data.company.currencyFormalName, 'US Dollar');
  });

  test('F. Security: OTP endpoints are gone, clients cannot self-declare a verified email, and unauthorized creation is blocked', async () => {
    for (const action of ['send', 'verify']) {
      const res = await request(app)
        .post(`/api/companies/email-otp/${action}`)
        .set('Authorization', `Bearer ${accountantToken}`)
        .send({ email: 'gone@gmail.com', otp: '123456' });
      assert.equal(res.status, 404);
    }

    const spoofed = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(validPayload({ name: 'Spoofed Verified Co', email: 'spoofed@gmail.com', emailVerified: true, emailVerificationToken: 'stale' }));
    assert.equal(spoofed.status, 201);
    assert.equal(spoofed.body.data.company.emailVerified, false);

    const unauthCreate = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send(validPayload({ name: 'Unauthorized Create Co' }));
    assert.equal(unauthCreate.status, 403);
  });
});

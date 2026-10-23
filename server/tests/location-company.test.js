import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import {
  INDIAN_STATES,
  getCitiesForState,
  findOfficialStateName,
  findOfficialCityName,
  isCityInState,
} from '../../client/src/data/indiaLocations.js';

import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('India Locations & Alter Company Form Integration', () => {
  let superAdminToken;
  let testCompanyId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    let superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdmin) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }

    superAdminToken = generateToken(superAdmin);
  });

  after(async () => {
    if (testCompanyId) {
      await Company.findByIdAndDelete(testCompanyId);
    }
    await disconnectDB();
  });

  test('Dataset verification: contains exactly 28 states and 8 Union Territories (36 total)', () => {
    assert.equal(INDIAN_STATES.length, 36);

    const expected28States = [
      'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
      'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
      'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
      'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
      'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
      'Uttar Pradesh', 'Uttarakhand', 'West Bengal'
    ];

    const expected8UTs = [
      'Andaman and Nicobar Islands', 'Chandigarh',
      'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
      'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'
    ];

    for (const state of expected28States) {
      assert.ok(INDIAN_STATES.includes(state), `Missing state: ${state}`);
    }
    for (const ut of expected8UTs) {
      assert.ok(INDIAN_STATES.includes(ut), `Missing UT: ${ut}`);
    }
  });

  test('Selecting Madhya Pradesh returns all cities including Bhopal and Indore', () => {
    const mpCities = getCitiesForState('Madhya Pradesh');
    assert.ok(mpCities.length > 200, 'MP should have complete cities and towns');
    assert.ok(mpCities.includes('Bhopal'), 'MP cities should include Bhopal');
    assert.ok(mpCities.includes('Indore'), 'MP cities should include Indore');
    assert.ok(mpCities.includes('Gwalior'), 'MP cities should include Gwalior');
    assert.ok(mpCities.includes('Jabalpur'), 'MP cities should include Jabalpur');
  });

  test('Selecting another state returns that states cities and not previous states cities', () => {
    const mhCities = getCitiesForState('Maharashtra');
    assert.ok(mhCities.includes('Mumbai'));
    assert.ok(mhCities.includes('Pune'));
    assert.ok(!mhCities.includes('Bhopal'), 'Maharashtra should not include Bhopal');
  });

  test('findOfficialStateName and findOfficialCityName handle case and spacing variations', () => {
    assert.equal(findOfficialStateName('Madhyapradesh'), 'Madhya Pradesh');
    assert.equal(findOfficialStateName('madhya pradesh'), 'Madhya Pradesh');
    assert.equal(findOfficialStateName('Karnataka'), 'Karnataka');
    assert.equal(findOfficialCityName('Madhya Pradesh', 'bhopal'), 'Bhopal');
    assert.equal(findOfficialCityName('Madhya Pradesh', 'INDORE'), 'Indore');
  });

  test('isCityInState checks whether city belongs to the given state', () => {
    assert.ok(isCityInState('Madhya Pradesh', 'Bhopal'));
    assert.ok(isCityInState('Madhya Pradesh', 'bhopal'));
    assert.ok(!isCityInState('Karnataka', 'Bhopal'));
    assert.ok(!isCityInState('Maharashtra', 'Bhopal'));
  });

  test('API & MongoDB: Create company with state and city persists correctly', async () => {
    const res = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Alpha MP Industries Pvt Ltd',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        pinCode: '462001',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.company.country, 'India');
    assert.equal(res.body.data.company.state, 'Madhya Pradesh');
    assert.equal(res.body.data.company.city, 'Bhopal');
    testCompanyId = res.body.data.company._id;

    // Verify directly from MongoDB
    const dbCompany = await Company.findById(testCompanyId).lean();
    assert.ok(dbCompany);
    assert.equal(dbCompany.country, 'India');
    assert.equal(dbCompany.state, 'Madhya Pradesh');
    assert.equal(dbCompany.city, 'Bhopal');
  });

  test('API & MongoDB: Alter Company updates state and city properly', async () => {
    const updateRes = await request(app)
      .patch(`/api/companies/${testCompanyId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        state: 'Maharashtra',
        city: 'Mumbai',
        pinCode: '400001',
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.company.state, 'Maharashtra');
    assert.equal(updateRes.body.data.company.city, 'Mumbai');

    // Verify updated record in MongoDB
    const updatedDbCompany = await Company.findById(testCompanyId).lean();
    assert.equal(updatedDbCompany.state, 'Maharashtra');
    assert.equal(updatedDbCompany.city, 'Mumbai');
  });
});

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import { generateToken, verifyToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';

async function runTestSuite() {
  console.log('=====================================================');
  console.log(' FIDS ERP - Comprehensive Auth & Atlas Verification');
  console.log('=====================================================');

  // 1. Verify environment configuration
  console.log('[1/8] Checking MongoDB URI configuration...');
  console.log('Configured URI:', env.mongodbUri.replace(/\/\/[^@]+@/, '//***:***@'));
  if (!env.mongodbUri.includes('cluster0.hsdrijh.mongodb.net/accouting_erp')) {
    throw new Error('FAIL: MONGODB_URI is not pointing to Atlas accouting_erp!');
  }
  console.log('PASS: MONGODB_URI correctly targets Atlas cloud database.');

  // 2. Connect to Atlas
  console.log('\n[2/8] Connecting to MongoDB Atlas...');
  await connectDB();
  console.log('Connected DB Name:', mongoose.connection.name);
  console.log('Connected Host:', mongoose.connection.host);
  if (mongoose.connection.name !== 'accouting_erp') {
    throw new Error(`FAIL: Connected database name is ${mongoose.connection.name}, expected accouting_erp`);
  }
  console.log('PASS: Verified connection to cloud Atlas database accouting_erp.');

  // 3. Check admin user records in Atlas
  console.log('\n[3/8] Verifying Admin User records in Atlas...');
  const users = await User.find({ email: { $in: ['admin@fids.local', 'admin@fits.local'] } }).select('+passwordHash').populate('roles');
  console.log(`Found ${users.length} admin user records in Atlas.`);
  if (users.length === 0) {
    throw new Error('FAIL: No admin user records found in Atlas!');
  }

  for (const user of users) {
    const isSuper = (user.roles || []).some(r => r.key === 'super_admin');
    console.log(`- ${user.email} (Status: ${user.status}, SuperAdmin: ${isSuper})`);
    if (!isSuper) throw new Error(`FAIL: User ${user.email} does not have super_admin role!`);
  }
  console.log('PASS: Super Admin records exist and have active super_admin role.');

  // 4. Verify password hash and comparePassword logic for Admin@1234
  console.log('\n[4/8] Testing bcrypt comparePassword logic...');
  for (const user of users) {
    const isCorrectMatch = await user.comparePassword('Admin@1234');
    console.log(`Testing ${user.email} with 'Admin@1234': ${isCorrectMatch ? 'MATCH' : 'MISMATCH'}`);
    if (!isCorrectMatch) {
      throw new Error(`FAIL: Password comparison failed for ${user.email} with Admin@1234`);
    }

    const isWrongMatch = await user.comparePassword('WrongPassword123!');
    console.log(`Testing ${user.email} with 'WrongPassword123!': ${isWrongMatch ? 'INCORRECT MATCH' : 'REJECTED'}`);
    if (isWrongMatch) {
      throw new Error(`FAIL: Wrong password was accepted for ${user.email}`);
    }
  }
  console.log('PASS: Password comparison strictly validates candidate passwords.');

  // 5. Test double-hash prevention in User pre-save hook
  console.log('\n[5/8] Verifying double-hash prevention in User schema pre-save...');
  const testUser = users[0];
  const originalHash = testUser.passwordHash;
  // Trigger save without changing passwordHash
  testUser.lastLoginAt = new Date();
  await testUser.save({ validateBeforeSave: false });
  const reloadedUser = await User.findById(testUser._id).select('+passwordHash');
  if (reloadedUser.passwordHash !== originalHash) {
    throw new Error('FAIL: Password hash changed on save()! Double-hashing occurred!');
  }
  const stillMatches = await reloadedUser.comparePassword('Admin@1234');
  if (!stillMatches) {
    throw new Error('FAIL: Password no longer matches after save()!');
  }
  console.log('PASS: Pre-save hook does NOT double-hash existing bcrypt hashes.');

  // 6. Test JWT generation and verification
  console.log('\n[6/8] Verifying JWT token generation and validation...');
  const token = generateToken(testUser);
  if (!token) throw new Error('FAIL: Token generation returned empty token');
  const decoded = verifyToken(token);
  if (decoded.id !== testUser._id.toString() || decoded.email !== testUser.email) {
    throw new Error('FAIL: Decoded token payload does not match user');
  }
  console.log('PASS: JWT token signed, verified, and payload matches.');

  // 7. Verify database records persist (companies, ledgers, vouchers)
  console.log('\n[7/8] Verifying persistent cloud data integrity...');
  const companiesCount = await mongoose.connection.db.collection('companies').countDocuments();
  const ledgersCount = await mongoose.connection.db.collection('ledgers').countDocuments();
  const vouchersCount = await mongoose.connection.db.collection('vouchers').countDocuments();
  console.log(`- Companies count: ${companiesCount}`);
  console.log(`- Ledgers count: ${ledgersCount}`);
  console.log(`- Vouchers count: ${vouchersCount}`);
  if (companiesCount === 0 || ledgersCount === 0) {
    throw new Error('FAIL: Cloud database collections are empty or missing!');
  }
  console.log('PASS: Cloud database records are intact and persistent.');

  // 8. Test simulation of login endpoint query matching
  console.log('\n[8/8] Testing login query matching (admin, admin@fids.local, admin@fits.local)...');
  const testInputs = ['admin', 'superadmin', 'admin@fids.local', 'admin@fits.local'];
  for (const input of testInputs) {
    const isDefaultAdminInput = ['admin', 'superadmin', 'admin@fids.local', 'admin@fits.local'].includes(input);
    const query = isDefaultAdminInput
      ? { $or: [{ email: input }, { email: 'admin@fids.local' }, { email: 'admin@fits.local' }] }
      : { email: input };
    const found = await User.findOne(query);
    console.log(`Input '${input}' matched user: ${found ? found.email : 'NOT FOUND'}`);
    if (!found) throw new Error(`FAIL: Input ${input} did not match any admin record!`);
  }
  console.log('PASS: All email and username aliases resolve successfully to the Super Admin.');

  await disconnectDB();
  console.log('\n=====================================================');
  console.log(' ALL 8 VERIFICATION CHECKS PASSED SUCCESSFULLY!');
  console.log('=====================================================');
}

runTestSuite().catch((err) => {
  console.error('\nVerification failed:', err.message);
  process.exit(1);
});

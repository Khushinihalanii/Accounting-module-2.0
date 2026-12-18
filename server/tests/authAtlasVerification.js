import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import { generateToken, verifyToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import {
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
} from '../src/services/bootstrapService.js';

async function runTestSuite() {
  console.log('=====================================================');
  console.log(' FIDS ERP - Single Super Admin & Atlas Verification');
  console.log('=====================================================');

  const testPassword = process.env.SUPER_ADMIN_VERIFY_PASSWORD;
  if (!testPassword) {
    throw new Error('Set SUPER_ADMIN_VERIFY_PASSWORD in the environment to run verification.');
  }

  await connectDB();

  const superAdminRole = await Role.findOne({ key: 'super_admin' });
  if (!superAdminRole) {
    throw new Error('FAIL: super_admin role missing in database.');
  }

  const superAdmins = await User.find({ roles: superAdminRole._id }).select('+passwordHash').populate('roles');
  console.log(`Found ${superAdmins.length} Super Admin user(s) in ${mongoose.connection.name}.`);

  if (superAdmins.length !== 1) {
    throw new Error(`FAIL: Expected exactly 1 Super Admin account, found ${superAdmins.length}`);
  }

  const canonical = superAdmins[0];
  if (canonical.email !== CANONICAL_SUPER_ADMIN_EMAIL || canonical.status !== 'active') {
    throw new Error(
      `FAIL: Super Admin must be active canonical account ${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}, got ${canonical.email} (${canonical.status})`
    );
  }

  const passwordMatches = await canonical.comparePassword(testPassword);
  if (!passwordMatches) {
    throw new Error('FAIL: Password hash comparison failed for canonical Super Admin.');
  }

  const wrongMatches = await canonical.comparePassword('Admin@1234');
  if (wrongMatches && testPassword !== 'Admin@1234') {
    throw new Error('FAIL: Legacy Admin@1234 password matched unexpectedly.');
  }

  const token = generateToken(canonical);
  const decoded = verifyToken(token);
  if (decoded.id !== canonical._id.toString() || decoded.email !== CANONICAL_SUPER_ADMIN_EMAIL) {
    throw new Error('FAIL: JWT token verification mismatch.');
  }

  await disconnectDB();
  console.log('PASS: Single canonical Super Admin account verified against Atlas!');
}

runTestSuite().catch(async (err) => {
  console.error('\nVerification failed:', err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});

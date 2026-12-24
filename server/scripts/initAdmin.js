import { parseArgs } from 'node:util';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  bootstrapSuperAdmin,
  hasSuperAdmin,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
  CANONICAL_SUPER_ADMIN_EMAIL,
} from '../src/services/bootstrapService.js';
import { env, getMongoTargetSummary } from '../src/config/env.js';
import AuditLog from '../src/models/AuditLog.js';
import User from '../src/models/User.js';

/**
 * The only supported way to create the Super Admin. Requires shell access to the server.
 *
 *   npm run setup:admin -- --confirm-db=<database name>
 *
 * Everything that can be checked without a connection is checked first, because connecting
 * also runs the application's normal startup index and role synchronisation.
 */
async function main() {
  const { values: args } = parseArgs({
    options: {
      'confirm-db': { type: 'string' },
      'allow-existing-users': { type: 'boolean', default: false },
    },
  });

  const target = getMongoTargetSummary(env.mongodbUri);
  console.log(`Target database: ${target.databaseName} on ${target.host}`);
  if (args['confirm-db'] !== target.databaseName) {
    throw new Error(
      'Confirm the target database by passing its exact name: npm run setup:admin -- --confirm-db=<database name>'
    );
  }

  const name = process.env.ADMIN_NAME || 'Super Administrator';
  const email = (process.env.ADMIN_EMAIL || CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL).trim();
  if (email.toLowerCase() !== CANONICAL_SUPER_ADMIN_EMAIL) {
    throw new Error(`Only canonical Super Admin email (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) is permitted.`);
  }

  const password = process.env.ADMIN_PASSWORD;
  if (!password || !password.trim() || password.length < 8) {
    throw new Error('ADMIN_PASSWORD environment variable (min 8 characters) is required for initial Super Admin bootstrap.');
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD cannot exceed 72 bytes.');
  }

  const setupKey = env.superAdminSetupKey;
  if (!setupKey) {
    throw new Error('SUPER_ADMIN_SETUP_KEY is not configured on the server.');
  }

  await connectDB(env.mongodbUri);

  if (await hasSuperAdmin()) {
    console.log(`Super Admin (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) already exists. Setup is locked.`);
    return;
  }

  // Users without any Super Admin suggests a wrong database or a broken role link, not a new install
  const existingUsers = await User.countDocuments({});
  if (existingUsers > 0 && !args['allow-existing-users']) {
    throw new Error(
      `This database already has ${existingUsers} user(s) but no Super Admin. Investigate first; pass --allow-existing-users only if creating a new Super Admin here is intended.`
    );
  }

  console.log(`Bootstrapping canonical Super Admin (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL})...`);
  const superAdmin = await bootstrapSuperAdmin({ name, email, password, setupKey });
  console.log('Super Admin initialized successfully.');

  try {
    await AuditLog.create({
      action: 'SETUP_SUPER_ADMIN',
      targetType: 'Auth',
      targetId: superAdmin._id,
      targetName: superAdmin.email,
      performedBy: superAdmin._id,
      reason: 'Super Admin provisioned with the server-side setup script',
      details: { source: 'cli', existingUsers },
    });
  } catch (auditErr) {
    console.warn('[AuditLog Warning] Failed to record SETUP_SUPER_ADMIN:', auditErr.message);
  }
}

main()
  .catch((err) => {
    console.error('Bootstrap error:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());

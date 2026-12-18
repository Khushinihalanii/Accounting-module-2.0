import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  bootstrapSuperAdmin,
  hasSuperAdmin,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
  CANONICAL_SUPER_ADMIN_EMAIL,
} from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';

async function main() {
  try {
    await connectDB();
    const exists = await hasSuperAdmin();
    if (exists) {
      console.log(`Super Admin (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) already exists. Setup is locked.`);
      process.exit(0);
    }

    const name = process.env.ADMIN_NAME || 'Super Administrator';
    const email = (process.env.ADMIN_EMAIL || CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL).trim();
    if (email.toLowerCase() !== CANONICAL_SUPER_ADMIN_EMAIL) {
      throw new Error(`Only canonical Super Admin email (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) is permitted.`);
    }

    const password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < 8) {
      throw new Error('ADMIN_PASSWORD environment variable (min 8 characters) is required for initial Super Admin bootstrap.');
    }

    const setupKey = process.env.SUPER_ADMIN_SETUP_KEY || env.superAdminSetupKey;

    console.log(`Bootstrapping canonical Super Admin (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL})...`);
    await bootstrapSuperAdmin({ name, email, password, setupKey });
    console.log('Super Admin initialized successfully.');
  } catch (err) {
    console.error('Bootstrap error:', err.message);
    process.exit(1);
  } finally {
    await disconnectDB();
  }
}

main();

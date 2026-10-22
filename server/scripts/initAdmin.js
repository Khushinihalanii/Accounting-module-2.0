import { connectDB, disconnectDB } from '../src/config/db.js';
import { bootstrapSuperAdmin, hasSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';

async function main() {
  try {
    await connectDB();
    const exists = await hasSuperAdmin();
    if (exists) {
      console.log('Super Admin already exists. Setup is locked.');
      process.exit(0);
    }

    const name = process.env.ADMIN_NAME || 'Super Administrator';
    const email = process.env.ADMIN_EMAIL || 'admin@fids.local';
    const password = process.env.ADMIN_PASSWORD || 'AdminPassword123!';
    const setupKey = process.env.SUPER_ADMIN_SETUP_KEY || env.superAdminSetupKey;

    console.log(`Bootstrapping Super Admin (${email})...`);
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

import request from 'supertest';
import { connectDB, disconnectDB } from '../src/config/db.js';
import app from '../src/app.js';

async function testHttpEndpoints() {
  const password = process.env.SUPER_ADMIN_VERIFY_PASSWORD;
  if (!password) {
    throw new Error('Set SUPER_ADMIN_VERIFY_PASSWORD in the environment to run verification.');
  }

  console.log('--- Starting HTTP Single Super Admin Endpoints Test ---');
  await connectDB();

  // 1. Canonical login (Admin@fids.local)
  const res1 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'Admin@fids.local', password });

  if (res1.status !== 200 || !res1.body.data?.token || !res1.body.data?.user?.isSuperAdmin) {
    throw new Error('Test 1 Failed (Canonical Login): ' + JSON.stringify(res1.body));
  }
  const token = res1.body.data.token;
  console.log('PASS 1: Canonical Super Admin login succeeded.');

  // 2. Reject alternate credentials / legacy aliases
  for (const altEmail of ['admin@fits.local', 'admin', 'superadmin']) {
    const altRes = await request(app)
      .post('/api/auth/login')
      .send({ email: altEmail, password });
    if (altRes.status !== 401) {
      throw new Error(`Test 2 Failed: Alternate credential '${altEmail}' was not rejected (status ${altRes.status})`);
    }
  }
  console.log('PASS 2: Legacy/alternate Super Admin identifiers rejected with 401.');

  // 3. Reject wrong password
  const res3 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'Admin@fids.local', password: 'WrongPassword999!' });
  if (res3.status !== 401) {
    throw new Error('Test 3 Failed: Invalid password was not rejected.');
  }
  console.log('PASS 3: Invalid password rejected with 401.');

  // 4. Verify authenticated /api/auth/me
  const res4 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  if (res4.status !== 200 || !res4.body.data?.user?.isSuperAdmin) {
    throw new Error('Test 4 Failed: /api/auth/me failed.');
  }
  console.log('PASS 4: /api/auth/me confirmed canonical Super Admin session.');

  await disconnectDB();
}

testHttpEndpoints().catch(async (err) => {
  console.error('\nHTTP Auth Test failed:', err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});

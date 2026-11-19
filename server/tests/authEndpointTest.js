import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';

async function testHttpEndpoints() {
  console.log('--- Starting HTTP Auth Endpoints Test against Atlas ---');
  await connectDB();

  // Test 1: Valid login with admin@fids.local
  console.log('\nTest 1: POST /api/auth/login with admin@fids.local / Admin@1234');
  const res1 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@fids.local', password: 'Admin@1234' });
  
  console.log('Status:', res1.status, '| Success:', res1.body.success);
  if (res1.status !== 200 || !res1.body.data?.token) {
    throw new Error('Test 1 Failed: ' + JSON.stringify(res1.body));
  }
  const token = res1.body.data.token;
  console.log('PASS: Logged in successfully. Token received.');

  // Test 2: Valid login with admin@fits.local (handling typo/autofill variation)
  console.log('\nTest 2: POST /api/auth/login with admin@fits.local / Admin@1234');
  const res2 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@fits.local', password: 'Admin@1234' });
  
  console.log('Status:', res2.status, '| Success:', res2.body.success);
  if (res2.status !== 200 || !res2.body.data?.token) {
    throw new Error('Test 2 Failed: ' + JSON.stringify(res2.body));
  }
  console.log('PASS: Logged in successfully with alias admin@fits.local.');

  // Test 3: Valid login with username 'admin'
  console.log('\nTest 3: POST /api/auth/login with username "admin" / Admin@1234');
  const res3 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin', password: 'Admin@1234' });
  
  console.log('Status:', res3.status, '| Success:', res3.body.success);
  if (res3.status !== 200 || !res3.body.data?.token) {
    throw new Error('Test 3 Failed: ' + JSON.stringify(res3.body));
  }
  console.log('PASS: Logged in successfully with username "admin".');

  // Test 4: Invalid password check
  console.log('\nTest 4: POST /api/auth/login with incorrect password');
  const res4 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@fids.local', password: 'WrongPassword999!' });
  
  console.log('Status:', res4.status, '| Error Code:', res4.body.error?.code);
  if (res4.status !== 401 || res4.body.error?.code !== 'INVALID_CREDENTIALS') {
    throw new Error('Test 4 Failed: ' + JSON.stringify(res4.body));
  }
  console.log('PASS: Correctly rejected invalid password with 401 INVALID_CREDENTIALS.');

  // Test 5: Verify authenticated session with GET /api/auth/me
  console.log('\nTest 5: GET /api/auth/me with Bearer token');
  const res5 = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);
  
  console.log('Status:', res5.status, '| User:', res5.body.data?.user?.email, '| SuperAdmin:', res5.body.data?.user?.isSuperAdmin);
  if (res5.status !== 200 || !res5.body.data?.user?.isSuperAdmin) {
    throw new Error('Test 5 Failed: ' + JSON.stringify(res5.body));
  }
  console.log('PASS: Session authenticated and confirmed as Super Admin.');

  await disconnectDB();
  console.log('\nAll HTTP Authentication Tests Passed Successfully!');
}

testHttpEndpoints().catch((err) => {
  console.error('\nHTTP Auth Test failed:', err.message);
  process.exit(1);
});

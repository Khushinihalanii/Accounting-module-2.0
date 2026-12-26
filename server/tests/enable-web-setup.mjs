// Preloaded by `npm test` only. Lets the test suite create its Super Admin over HTTP;
// a running server refuses to start with this flag (see validateEnv in src/config/env.js).
process.env.TEST_ONLY_WEB_SUPER_ADMIN_SETUP = 'true';

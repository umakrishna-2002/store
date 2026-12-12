const crypto = require('crypto');
const { defineConfig } = require('@playwright/test');

// Phase 1 marketplace tests run against tests/support/test-server.js (real /api
// handlers + in-memory fake Supabase). The owner bootstrap password for that
// server is generated per run so no credential is stored in the repository.
// Worker processes inherit this environment from the main runner process.
if (!process.env.OWNER_BOOTSTRAP_PASSWORD) {
  process.env.OWNER_BOOTSTRAP_PASSWORD = `Test-${crypto.randomBytes(9).toString('hex')}-1`;
}
// Store / staff endpoint tests: per-run PINs and a fake Razorpay secret (signatures only, no network).
for (const [k, v] of [
  ['TEST_ADMIN_PIN', String(crypto.randomInt(100000, 999999))],
  ['TEST_DELIVERY_PIN', String(crypto.randomInt(100000, 999999))],
  ['TEST_RAZORPAY_SECRET', crypto.randomBytes(16).toString('hex')]
]) {
  if (!process.env[k]) process.env[k] = v;
}
const TEST_PORT = process.env.TEST_PORT || '3100';
process.env.TEST_BASE_URL = process.env.TEST_BASE_URL || `http://localhost:${TEST_PORT}`;

module.exports = defineConfig({
  testDir: './tests',
  // The UI suites share one in-memory database on the test server (seeded and
  // reset per test), so they must not run at the same time.
  workers: 1,
  timeout: 30000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    browserName: 'chromium',
    channel: 'chrome',
    viewport: { width: 430, height: 900 },
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: 'node tests/support/test-server.js',
    url: `${process.env.TEST_BASE_URL}/index.html`,
    reuseExistingServer: false,
    timeout: 20000,
    env: {
      OWNER_BOOTSTRAP_PASSWORD: process.env.OWNER_BOOTSTRAP_PASSWORD,
      OWNER_USERNAME: 'owner_owner',
      ADMIN_PIN: process.env.TEST_ADMIN_PIN,
      DELIVERY_PIN: process.env.TEST_DELIVERY_PIN,
      RAZORPAY_KEY_SECRET: process.env.TEST_RAZORPAY_SECRET,
      TEST_PORT
    }
  }
});

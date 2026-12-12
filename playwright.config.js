const crypto = require('crypto');
const { defineConfig } = require('@playwright/test');

// Phase 1 marketplace tests run against tests/support/test-server.js (real /api
// handlers + in-memory fake Supabase). The owner bootstrap password for that
// server is generated per run so no credential is stored in the repository.
// Worker processes inherit this environment from the main runner process.
if (!process.env.OWNER_BOOTSTRAP_PASSWORD) {
  process.env.OWNER_BOOTSTRAP_PASSWORD = `Test-${crypto.randomBytes(9).toString('hex')}-1`;
}
const TEST_PORT = process.env.TEST_PORT || '3100';
process.env.TEST_BASE_URL = process.env.TEST_BASE_URL || `http://localhost:${TEST_PORT}`;

module.exports = defineConfig({
  testDir: './tests',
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
      TEST_PORT
    }
  }
});

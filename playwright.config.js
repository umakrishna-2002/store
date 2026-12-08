const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    browserName: 'chromium',
    channel: 'chrome',
    viewport: { width: 430, height: 900 },
    screenshot: 'only-on-failure'
  }
});

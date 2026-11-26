// Run: npx playwright test   (serves this folder on :53913 with Python's static server)
const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.js/,
  timeout: 120000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:53913', browserName: 'chromium' },
  webServer: { command: 'python3 -m http.server 53913 --bind 127.0.0.1', port: 53913, reuseExistingServer: false, cwd: __dirname }
});

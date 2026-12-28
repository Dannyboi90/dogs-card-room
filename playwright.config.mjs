import { defineConfig, devices } from '@playwright/test';

// Locally, set PW_CHROME_CHANNEL=chrome to drive an installed Chrome instead of the bundled Chromium.
const chrome = process.env.PW_CHROME_CHANNEL ? { channel: process.env.PW_CHROME_CHANNEL } : {};
// Set SITE_ORIGIN (for example https://dannyboi90.github.io) to run the same tests against a deployed copy.
const live = process.env.SITE_ORIGIN, origin = live || 'http://localhost:4173';
const proxy = live && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {};
export default defineConfig({
  testDir: 'e2e',
  timeout: 45000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: { baseURL: origin, trace: 'off', ...proxy },
  ...(live ? {} : { webServer: { command: 'node scripts/serve.mjs', url: 'http://localhost:4173/dogs-card-room/', reuseExistingServer: !process.env.CI } }),
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...chrome } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});

import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', timeout: 60_000, expect: { timeout: 10_000 }, fullyParallel: false, workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:3000', channel: process.env.PLAYWRIGHT_CHANNEL || 'chromium', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [{ name: 'desktop-1366', use: { browserName: 'chromium', viewport: { width: 1366, height: 768 } } }, { name: 'desktop-1920', use: { browserName: 'chromium', viewport: { width: 1920, height: 1080 } } }],
  webServer: { command: 'npm run dev', url: 'http://localhost:3000/overview', reuseExistingServer: true, timeout: 60_000 },
});

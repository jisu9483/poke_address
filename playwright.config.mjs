import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  expect: { timeout: 20000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  outputDir: 'tests/.results',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    locale: 'ko-KR',
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: {
    command: 'node tests/serve.mjs 4173',
    url: 'http://localhost:4173/index.html',
    reuseExistingServer: true,
  },
});

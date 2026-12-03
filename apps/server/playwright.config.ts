import { defineConfig, devices, chromium } from '@playwright/test';

const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  : chromium.executablePath();

export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }]
  ],
  use: {
    baseURL: process.env.BASE_URL ?? 'https://example.com',
    headless: process.env.PLAYWRIGHT_HEADLESS === 'false' ? false : true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      executablePath: chromiumExecutable
    }
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], executablePath: chromiumExecutable }
    }
  ]
});

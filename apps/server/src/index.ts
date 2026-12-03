import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';

import { port, startServer } from './app.js';

const prepareBrowser = async (): Promise<void> => {
  const browserCache = process.env.PLAYWRIGHT_BROWSERS_PATH
    ? path.resolve(process.env.PLAYWRIGHT_BROWSERS_PATH)
    : null;

  if (browserCache) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = browserCache;
  }

  let executablePath = chromium.executablePath();

  if (executablePath) {
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = executablePath;
  }

  if (!fs.existsSync(executablePath)) {
    const serverDir = fs.existsSync(path.resolve(process.cwd(), 'apps/server'))
      ? path.resolve(process.cwd(), 'apps/server')
      : process.cwd();
    const cli = process.platform === 'win32'
      ? path.join(serverDir, '..', '..', 'node_modules', '.bin', 'playwright.cmd')
      : path.join(serverDir, '..', '..', 'node_modules', '.bin', 'playwright');

    const install = spawnSync(cli, ['install', 'chromium'], {
      cwd: path.resolve(serverDir, '..', '..'),
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browserCache ?? process.env.PLAYWRIGHT_BROWSERS_PATH ?? '' },
      stdio: 'inherit'
    });

    if (install.status !== 0) {
      throw new Error(`Chromium installation failed with exit code ${install.status ?? 'unknown'}`);
    }

    executablePath = chromium.executablePath();
  }

  if (!fs.existsSync(executablePath)) {
    throw new Error(`Chromium executable is missing at ${executablePath}`);
  }

  const browser = await chromium.launch({ headless: true });
  await browser.close();

  console.log(JSON.stringify({
    playwrightBrowserCache: browserCache ?? 'default OS cache',
    playwrightExecutable: executablePath,
    chromiumLaunchVerified: true
  }));
};

prepareBrowser()
  .then(() => startServer(port))
  .catch((error) => {
    console.error('Failed to start TestPilot AI API:', error instanceof Error ? error.message : error);
    process.exit(1);
  });

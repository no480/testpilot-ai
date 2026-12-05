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
    const rootDir = fs.existsSync(path.resolve(process.cwd(), 'apps/server'))
      ? process.cwd()
      : path.resolve(process.cwd(), '../..');
    const cli = process.platform === 'win32'
      ? path.join(rootDir, 'node_modules', '.bin', 'playwright.cmd')
      : path.join(rootDir, 'node_modules', '.bin', 'playwright');

    const install = spawnSync(cli, ['install', 'chromium', 'chromium-headless-shell'], {
      cwd: rootDir,
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browserCache ?? process.env.PLAYWRIGHT_BROWSERS_PATH ?? '' },
      stdio: 'inherit'
    });

    if (install.status !== 0) {
      throw new Error(`Chromium installation failed with exit code ${install.status ?? 'unknown'}`);
    }

    executablePath = findCachedChromium(browserCache ?? '') ?? chromium.executablePath();
    if (executablePath) process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = executablePath;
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

const findCachedChromium = (cacheDir: string): string | null => {
  if (!fs.existsSync(cacheDir)) return null;
  const candidates: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (/^(chrome|chrome-linux64|chrome-headless-shell)$/i.test(entry.name) || entry.name === 'chrome.exe') candidates.push(fullPath);
    }
  };
  walk(cacheDir);
  return candidates.find((candidate) => candidate.includes('chromium-') && !candidate.includes('headless_shell'))
    ?? candidates.find((candidate) => candidate.includes('chromium-'))
    ?? null;
};

prepareBrowser()
  .then(() => startServer(port))
  .catch((error) => {
    console.error('Failed to start TestPilot AI API:', error instanceof Error ? error.message : error);
    process.exit(1);
  });

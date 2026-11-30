import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(scriptDir, '../../..');
const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH
  ? path.resolve(process.env.PLAYWRIGHT_BROWSERS_PATH)
  : 'default OS Playwright cache';

const { chromium } = await import('playwright');
const serverPackage = JSON.parse(fs.readFileSync(path.join(workspace, 'apps/server/package.json'), 'utf8'));
const packageVersion = JSON.parse(fs.readFileSync(path.join(workspace, 'node_modules/playwright/package.json'), 'utf8')).version;

const executablePath = chromium.executablePath();
const executableExists = fs.existsSync(executablePath);

console.log(JSON.stringify({
  serverPackagePlaywright: serverPackage.dependencies?.playwright ?? 'missing',
  installedPlaywright: packageVersion,
  browsersPath,
  executablePath,
  executableExists
}));

if (!executableExists) {
  console.error('[Playwright] Chromium executable is missing. Browser installation did not produce the expected binary.');
  process.exit(1);
}

try {
  const browser = await chromium.launch({ headless: true });
  await browser.close();
  console.log('[Playwright] Chromium launch verification passed.');
} catch (error) {
  console.error('[Playwright] Chromium launch verification failed:', error instanceof Error ? error.message : error);
  process.exit(1);
}

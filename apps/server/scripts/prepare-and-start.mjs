import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(scriptDir, '../../..');

if (process.env.NODE_ENV === 'production') {
  const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH
    ? path.resolve(process.env.PLAYWRIGHT_BROWSERS_PATH)
    : path.resolve('/opt/render/.cache/ms-playwright');

  process.env.PLAYWRIGHT_BROWSERS_PATH = browsersPath;

  const playwrightCli = process.platform === 'win32'
    ? path.join(workspace, 'node_modules', '.bin', 'playwright.cmd')
    : path.join(workspace, 'node_modules', '.bin', 'playwright');

  const install = spawnSync(playwrightCli, ['install', '--with-deps', 'chromium'], {
    cwd: workspace,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath },
    stdio: 'inherit'
  });

  if (install.status !== 0) {
    console.error('[Playwright] Production browser installation failed.');
    process.exit(install.status ?? 1);
  }
}

process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH
  ? path.resolve(process.env.PLAYWRIGHT_BROWSERS_PATH)
  : process.env.PLAYWRIGHT_BROWSERS_PATH;

const verify = spawnSync(process.execPath, [path.join(workspace, 'apps/server/scripts/verify-playwright-browser.mjs')], {
  cwd: workspace,
  env: process.env,
  stdio: 'inherit'
});

if (verify.status !== 0) {
  console.error('[Playwright] Startup verification failed; refusing to start the API.');
  process.exit(verify.status ?? 1);
}

const start = spawnSync(process.execPath, [path.join(workspace, 'apps/server/dist/index.js')], {
  cwd: workspace,
  env: process.env,
  stdio: 'inherit'
});

process.exit(start.status ?? 0);

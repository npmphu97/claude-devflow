#!/usr/bin/env node
// Screenshot routes of the running app at every required viewport, with the project's own Playwright.
// One command instead of driving a browser step by step: the output is a few text lines per shot (HTTP
// status, page errors, horizontal overflow), so images only need to be opened when something looks off.
//   node scripts/devflow/ui-shots.mjs [--record] [--base-url <url>] /route...
// Config "ui": { paths, viewports?, baseUrl?, storageState? (login saved by Playwright), packageDir? (where
// playwright is installed, e.g. "frontend") }. --record hands the first route's shots to flow ui-evidence.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, repoRoot } from './config.mjs';
import { viewports } from './ui-evidence.mjs';

const SIZES = {
  desktop: { viewport: { width: 1280, height: 800 } },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

const die = message => {
  console.error(`✖ ${message}`);
  process.exit(1);
};

// Git Bash on Windows rewrites an argument like /admin into <git install dir>/admin: undo that.
const gitDirPrefix = process.env.EXEPATH?.replace(/\\/g, '/').replace(/(\/usr)?(\/bin)?\/?$/, '');
const asRoute = arg => (gitDirPrefix && arg.startsWith(`${gitDirPrefix}/`) ? arg.slice(gitDirPrefix.length) : arg);

const routes = [];
let record = false;
let baseUrl = null;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--record') record = true;
  else if (argv[i] === '--base-url') baseUrl = argv[++i];
  else routes.push(asRoute(argv[i]));
}

const root = repoRoot();
const cfg = loadConfig(root);
baseUrl ??= cfg.ui?.baseUrl;
if (!routes.length) die('usage: ui-shots.mjs [--record] [--base-url <url>] /route...');
if (!baseUrl) die('no base URL: set "ui.baseUrl" in .devflow.json or pass --base-url.');
const views = viewports(cfg);
const unknown = views.filter(v => !SIZES[v]);
if (unknown.length) die(`no screen size for viewport "${unknown[0]}" (known: ${Object.keys(SIZES).join(', ')}).`);

function playwright() {
  const require = createRequire(join(resolve(root, cfg.ui?.packageDir ?? '.'), 'package.json'));
  for (const name of ['playwright', '@playwright/test']) {
    try {
      return require(name);
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e;
    }
  }
  return die('Playwright is not installed here: set "ui.packageDir", or take the screenshots another way and record them with flow ui-evidence.');
}

const gitDir = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).stdout.trim();
const out = join(resolve(root, gitDir), 'devflow-logs', 'ui-shots', String(Date.now()));
mkdirSync(out, { recursive: true });

const browser = await playwright().chromium.launch();
const shots = [];
let failed = false;
try {
  for (const view of views) {
    const context = await browser.newContext({
      ...SIZES[view],
      ...(cfg.ui?.storageState ? { storageState: resolve(root, cfg.ui.storageState) } : {}),
    });
    for (const [i, route] of routes.entries()) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      const file = join(out, `${view}-${i + 1}.png`);
      try {
        const response = await page.goto(new URL(route, baseUrl).href, { waitUntil: 'load' });
        // Apps that poll never go idle: wait briefly, then shoot what is there.
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        const status = response?.status() ?? 200;
        const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
        await page.screenshot({ path: file, fullPage: true });
        if (status >= 400) failed = true;
        if (i === 0) shots.push(`${view}=${file}`);
        console.log(`${view} ${route}: HTTP ${status}, ${errors.length} error(s)` +
          `${overflow > 0 ? `, overflows ${overflow}px sideways` : ''} → ${file}`);
      } catch (e) {
        failed = true;
        console.log(`${view} ${route}: FAILED ${e.message.split('\n')[0]}`);
      }
      for (const message of errors.slice(0, 3)) console.log(`    ${message.slice(0, 200)}`);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}

if (failed) die('a page did not load: nothing recorded.');
if (record) {
  const flow = join(dirname(fileURLToPath(import.meta.url)), 'flow.mjs');
  const r = spawnSync(process.execPath, [flow, 'ui-evidence', ...shots.flatMap(s => ['--shot', s])], { cwd: root, stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

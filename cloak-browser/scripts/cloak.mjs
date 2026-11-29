#!/usr/bin/env node
// CloakBrowser stealth Chromium, driven with normal Playwright.
//
// Library:
//   import { launch } from '/home/nfisher/.agents/skills/cloak-browser/scripts/cloak.mjs';
//   const h = await launch({ url: 'https://example.com', humanize: true });
//   await h.page.getByRole('button', { name: 'Continue' }).click();
//   await h.close();
//
// CLI:
//   node cloak.mjs demo    # headless smoke test

import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const CACHE = process.env.CLOAK_BROWSER_CACHE || path.join(os.homedir(), '.cache/cloak-browser');

// --- module resolution ---------------------------------------------------------
// Installed under CACHE by setup.sh, never inside the skills repo.
function resolutionRoots() {
  const roots = [];
  if (process.env.CLOAK_BROWSER_MODULE) {
    roots.push(path.join(path.resolve(process.env.CLOAK_BROWSER_MODULE), 'package.json'));
  }
  roots.push(path.join(CACHE, 'package.json'));
  roots.push(path.join(process.cwd(), 'package.json'));
  return roots;
}

async function loadCloak() {
  const tried = [];
  for (const root of resolutionRoots()) {
    try {
      const resolved = createRequire(root).resolve('cloakbrowser');
      return await import(pathToFileURL(resolved).href);
    } catch (error) {
      tried.push(`${root}: ${error.code ?? error.message}`);
    }
  }
  throw new Error(
    'cloakbrowser is not installed. Run: bash ' +
      path.join(path.dirname(SELF), 'setup.sh') +
      '\nTried:\n  ' +
      tried.join('\n  '),
  );
}

function resolveProfile(name) {
  if (path.isAbsolute(name)) return name;
  if (name.includes('/')) return path.resolve(name);
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, '-');
  return path.join(CACHE, 'profiles', safe);
}

// --- library -------------------------------------------------------------------
// Ephemeral and headless by default. Some sites still flag headless even with the
// binary's patches, so for a stubborn target pass headless: false under a working
// display or `xvfb-run -a`.
export async function launch(options = {}) {
  const cloak = await loadCloak();
  const {
    url,
    profile,
    headless = true,
    humanize = false,
    geoip = false,
    proxy,
    timezone,
    locale,
    args = [],
    viewport,
    timeout = 60000,
  } = options;

  const persistent = Boolean(profile);
  const dir = persistent ? resolveProfile(profile) : null;
  const viewportOption = viewport === undefined ? {} : { viewport };

  const browser = persistent
    ? null
    : await cloak.launch({ headless, humanize, geoip, proxy, timezone, locale, args });
  const context = persistent
    ? await cloak.launchPersistentContext({
        userDataDir: dir,
        headless,
        humanize,
        geoip,
        proxy,
        timezone,
        locale,
        args,
        ...viewportOption,
      })
    : await browser.newContext(viewportOption);

  const page = context.pages()[0] ?? (await context.newPage());
  const close = async () => {
    try {
      if (browser) await browser.close();
      else await context.close();
    } catch {}
  };

  try {
    if (url) await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  } catch (error) {
    await close();
    throw error;
  }

  return { browser, context, page, profile: dir, close };
}

// --- CLI -----------------------------------------------------------------------
async function cmdDemo() {
  const h = await launch({ headless: true, url: 'https://example.com' });
  try {
    console.log(await h.page.title());
  } finally {
    await h.close();
  }
}

function usage() {
  process.stderr.write(
    `Usage:
  node ${SELF} demo

Library:
  import { launch } from '${SELF}';
`,
  );
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') flags.help = true;
    else if (arg.startsWith('--')) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`${arg} needs a value`);
      }
      flags[arg.slice(2)] = value;
      i += 1;
    } else positional.push(arg);
  }
  return { cmd: positional[0], flags };
}

async function main(argv) {
  const { cmd, flags } = parseArgs(argv);
  if (!cmd || cmd === 'help' || flags.help) {
    usage();
    return;
  }
  if (cmd === 'demo') return cmdDemo();
  throw new Error(`unknown command: ${cmd}`);
}

function invokedDirectly() {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(SELF);
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}

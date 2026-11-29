---
name: "cloak-browser"
description: "Use only when a site blocks normal Playwright automation with bot detection (Cloudflare Turnstile, reCAPTCHA, DataDome, FingerprintJS, Kasada, Akamai): runs CloakBrowser's stealth Chromium from WSL behind the normal Playwright API. Not a general browser; it needs a license key and a ~200MB binary, and the free tier allows one session at a time."
---

# CloakBrowser: stealth Chromium for bot-walled sites

CloakBrowser ships a Chromium build with fingerprint patches compiled into the
binary, and exposes the normal Playwright API. Use it only after
`playwright-windows` or the Playwright CLI is blocked: a challenge loop, a 403 a
normal browser does not get, or a page that never clears. It is a Linux binary
that spoofs Windows, so it does not give Windows rendering. For rendering,
screenshots and general browsing, stay on `playwright-windows`.

## Rules

- One session at a time on the free key. Serialise cloak runs; never fan
  subagents onto it. Parallel work belongs on `playwright-windows`.
- Always call `h.close()`. Never leave a cloak browser running.
- Do not solve a CAPTCHA by hand or with a service. Cloak avoids most challenges.
  If one still appears, the config is wrong (headed, proxy, fonts, warm profile),
  not something to click through.
- The license key is a secret. Never print it. It lives in
  `~/.cloakbrowser/license.key` and is read automatically.

## Setup (once)

```bash
bash ~/.agents/skills/cloak-browser/scripts/setup.sh
```

Installs `cloakbrowser` and `playwright-core` under `~/.cache/cloak-browser`,
copies the Windows font families from `/mnt/c/Windows/Fonts`, and refreshes the
font cache. The Linux binary presents as Windows, so missing Windows fonts are
themselves a bot signal.

Then, in a real terminal, get a free key (one email) and pre-download the binary:

```bash
C=~/.cache/cloak-browser/node_modules/.bin
"$C/cloakbrowser" login     # saves ~/.cloakbrowser/license.key
"$C/cloakbrowser" install   # ~200MB; first launch downloads it otherwise
```

For CI or a non-interactive shell, set `CLOAKBROWSER_LICENSE_KEY` for that
command only. Never echo it.

## Library usage

```js
import { launch } from '/home/nfisher/.agents/skills/cloak-browser/scripts/cloak.mjs';

const h = await launch({
  url: 'https://protected.example',
  humanize: true,       // human-like mouse, typing and scroll
  // headless: false,   // stronger; run the script under xvfb-run (see below)
  // profile: 'example',// keep cookies and the fingerprint seed
});
try {
  await h.page.getByRole('button', { name: 'Continue' }).click();
  await h.page.screenshot({ path: '/tmp/opencode/shot.png' });
} finally {
  await h.close();
}
```

The helper resolves the package from the cache, so the script runs from any
directory. `h.browser`, `h.context` and `h.page` are ordinary Playwright objects.

| option | default | meaning |
|---|---|---|
| `url` | none | navigate after launch |
| `headless` | `true` | `false` for anti-bot work and profiles |
| `humanize` | `false` | human-like input; enable for behavioral checks |
| `profile` | ephemeral | name or path; persists cookies and the fingerprint seed |
| `proxy` | none | `http://user:pass@host:port` or `socks5://...` |
| `geoip` | `false` | match timezone and locale to the proxy exit IP |
| `timezone`, `locale` | binary defaults | override when not using `geoip` |
| `args` | `[]` | extra Chromium flags, e.g. `['--disable-http2']` |
| `viewport` | Chromium's real window | pass `{ width, height }` only if needed |

Smoke test, no target needed:

```bash
node ~/.agents/skills/cloak-browser/scripts/cloak.mjs demo
```

`playwright-cli` cannot drive this browser. The wrapper launches through Playwright's
debug pipe, which conflicts with the debug port a CDP attach needs. Write the flow as
a script with `launch()`, and use `playwright-windows` when you want the CLI's
snapshot loop.

## Headed runs and persistent profiles

Harder sites want a headed browser. `DISPLAY=:0` on this WSL box can be stale,
so wrap the whole script in a virtual display instead of relying on it:

```bash
xvfb-run -a -s "-screen 0 1920x1080x24" node flow.mjs
```

Use `headless: false` in the script. Persistent profiles (`profile: 'name'`) are
also most reliable on the headed path; headless plus a profile has stalled here.
Profiles live in `~/.cache/cloak-browser/profiles/<name>`. Delete the directory
to rotate the identity.

For a site that challenges every fresh session, warm a persistent profile once
with `args: ['--disable-http2']`, then relaunch without it.

## Humanize quirks

If a humanized read stalls, for example `locator.innerText()` timing out on a
page that clearly has the text, use the raw object for that one call:

```js
await h.page._original.innerText('h1');
```

Avoid `page.query_selector()`: element handles bypass the humanize pipeline, so
mouse and keyboard events stop being human-like.

## Troubleshooting

- **`No CloakBrowser license key`** - run `cloakbrowser login` once. The key file
  is `~/.cloakbrowser/license.key`.
- **License or session cap error** - another cloak browser is running. Find and
  close it before retrying. The free tier allows one session.
- **First launch seems stuck** - it is downloading the ~200MB binary. Run
  `cloakbrowser install` first, or wait.
- **`Missing X server or $DISPLAY`** - no live display. Use `xvfb-run -a` with
  `headless: false`, or stay headless.
- **Still blocked** - in order: headed under Xvfb, a residential proxy with
  `geoip: true`, check the fonts (`fc-list | grep -i "segoe\|calibri"`), then warm
  a persistent profile.
- **Auto-update** - on by default, so the binary stays current. Set
  `CLOAKBROWSER_AUTO_UPDATE=false` to keep a known build.

The wrapper is MIT; the Chromium binary is closed source, downloaded for a
licensed key, and signature-verified on download. Install it only from the
official npm package.

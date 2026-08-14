// Shared Chrome/Chromium discovery for the e2e harness and demo build.
//
// Resolution order (first existing executable wins):
//   1. $HIL_CHROME
//   2. $CHROME_PATH
//   3. playwright-core's pinned browser (works when `npx playwright install
//      chromium` has provisioned the matching revision)
//   4. any chromium-* revision under the playwright browsers path (~/.cache/ms-playwright)
//   5. common system Chrome/Chromium locations
//
// Throws with actionable guidance when nothing is found.

import { statSync, readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

function existsFile(p) {
  try { return statSync(p).isFile(); } catch { return false; }
}

function playwrightCacheCandidates() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(homedir(), ".cache", "ms-playwright"),
  ].filter(Boolean);
  const out = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const dirs = readdirSync(root)
      .filter((d) => /^chromium[-_]?\d*$/.test(d) && !d.includes("headless"))
      .sort()
      .reverse(); // newest revision first
    for (const d of dirs) {
      for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-win/chrome.exe"]) {
        const p = path.join(root, d, sub);
        if (existsFile(p)) out.push(p);
      }
    }
  }
  return out;
}

export function findChrome() {
  const pinned = (() => { try { return chromium.executablePath(); } catch { return null; } })();
  const candidates = [
    process.env.HIL_CHROME,
    process.env.CHROME_PATH,
    existsFile(pinned ?? "") ? pinned : null,
    ...playwrightCacheCandidates(),
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ].filter(Boolean);
  const found = candidates.find(existsFile);
  if (found) return found;
  throw new Error(
    "No Chrome/Chromium executable found. Set HIL_CHROME (or CHROME_PATH) to a Chrome binary, " +
    "or install a Playwright Chromium revision into ~/.cache/ms-playwright " +
    "(e.g. `npx playwright@1.62 install chromium`).",
  );
}

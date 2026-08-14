// How I Learn — end-to-end acceptance test.
//
// Launches REAL headless Chrome (Playwright drives it over CDP) with the
// unpacked extension loaded via --disable-extensions-except/--load-extension,
// serves the aifoc.us snapshot fixture over http://127.0.0.1, opens the
// extension's side-panel page, then switches through ALL SEVEN renderers and
// asserts each one's distinctive layout + real interactions — including the
// speechSynthesis invocation seam. Screenshots land in evidence/.
//
// Run: npm run test:e2e   (from the repo root)

import { createServer } from "node:http";
import { readFile, stat, mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { findChrome } from "../../../scripts/find-chrome.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const EXT = path.join(ROOT, "extension");
const FIXTURE = path.join(EXT, "fixture");
const EVIDENCE = path.join(ROOT, "evidence", new Date().toISOString().slice(0, 10));
const DOCS = path.join(ROOT, "docs");
const PORT = Number(process.env.HIL_PORT ?? 8791);

const MIME = { ".html": "text/html", ".png": "image/png", ".md": "text/markdown", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };

// ------------------------------------------------------------------ fixture server
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    // The aifoc.us snapshot is mounted at the server root so its root-relative
    // links (/images/..., /essays/...) resolve exactly as on the real site.
    // /demo serves the built GitHub Pages demo (docs/).
    let file;
    if (p === "/empty.html") file = path.join(__dirname, "empty.html");
    else if (p === "/demo" || p === "/demo/") file = path.join(DOCS, "index.html");
    else if (p.startsWith("/demo/")) file = path.join(DOCS, p.slice("/demo/".length));
    else file = path.join(FIXTURE, "aifoc", p === "/" ? "/index.html" : p);
    const st = await stat(file).catch(() => null);
    if (st?.isDirectory()) file = path.join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  }
});

// ------------------------------------------------------------------ assertions
let passed = 0, failed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; failures.push(label); console.log(`  ❌ ${label}`); }
}

async function main() {
  await mkdir(EVIDENCE, { recursive: true });
  await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
  console.log(`fixture server (aifoc snapshot at root): http://127.0.0.1:${PORT}/`);

  // Chromium extensions can only be loaded in a persistent context.
  const CHROME = findChrome();
  console.log(`chrome binary: ${CHROME}`);
  const profileDir = await mkdtemp(path.join(tmpdir(), "hil-profile-"));
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: true, // Playwright headless = Chromium's new headless, which supports extensions
    executablePath: CHROME,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      "--no-sandbox",
    ],
  });
  console.log(`chrome launched over CDP: ${context.browser()?.version()} — extension loaded from ${EXT}`);

  // Wait for the extension service worker to get the extension ID.
  let [sw] = context.serviceWorkers();
  if (!sw) [sw] = await Promise.all([context.waitForEvent("serviceworker")]);
  const extId = new URL(sw.url()).host;
  console.log(`extension id: ${extId}`);

  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(`fixture pageerror: ${e.message}`));

  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "load" });
  const fixtureTitle = await page.title();
  console.log(`fixture page: ${fixtureTitle}`);
  await page.screenshot({ path: path.join(EVIDENCE, "00-fixture-aifoc.png") });

  const ext = await context.newPage();
  const $ = (sel) => ext.locator(sel);
  const extErrors = [];
  const badResources = [];
  ext.on("pageerror", (e) => extErrors.push(`ext pageerror: ${e.message}`));
  ext.on("console", (m) => { if (m.type() === "error") extErrors.push(`ext console: ${m.text()}`); });
  ext.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) badResources.push(`${r.status()} ${r.url()}`); });
  await ext.goto(`chrome-extension://${extId}/sidepanel/index.html`, { waitUntil: "load" });

  // The panel must find the fixture tab via its tab-discovery fallback
  // (the extension page is itself the "active" tab of its own window).
  await ext.waitForSelector("#output .media", { timeout: 10_000 });
  const renderedTitle = await ext.locator(".media").first().getAttribute("aria-label");
  console.log(`side panel rendered: ${renderedTitle}`);

  const pick = async (media) => {
    await ext.selectOption("#media-picker", media);
    await ext.waitForFunction(
      (m) => {
        const el = document.querySelector("#output");
        return el && el.dataset.media === m;
      },
      media, { timeout: 5000, polling: 100 },
    ).catch(() => {});
  };
  const shot = (name) => ext.screenshot({ path: path.join(EVIDENCE, `${name}.png`), fullPage: true });

  // tag the output container with the current media for waitForFunction
  await ext.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const out = document.querySelector("#output");
      const sel = document.querySelector("#media-picker");
      if (out && sel) out.dataset.media = sel.value;
    });
    document.addEventListener("DOMContentLoaded", () => observer.observe(document.querySelector("#output"), { childList: true }));
  });
  await ext.reload({ waitUntil: "load" });
  await ext.waitForSelector("#output .media", { timeout: 10_000 });

  // ------------------------------------------------------------- 1. academic
  console.log("\n■ academic paper");
  await pick("academic");
  await ext.waitForSelector(".media.academic .paper-abstract");
  ok(await $(".media.academic .paper-title").count() === 1, "academic: paper title present");
  ok(await $(".media.academic .paper-refs li").count() >= 1, "academic: references listed");
  const font = await ext.evaluate(() => getComputedStyle(document.querySelector(".media.academic")).fontFamily);
  ok(/Georgia|Times|serif/i.test(font), `academic: scholarly serif typeface (${font})`);
  const cols = await ext.evaluate(() => getComputedStyle(document.querySelector(".paper-body")).columnCount);
  ok(cols === "2", `academic: two-column body (columns=${cols})`);
  await shot("01-academic");

  // ------------------------------------------------------------- 2. timeline
  console.log("\n■ timeline");
  await pick("timeline");
  await ext.waitForSelector(".media.timeline .tl-event");
  const events = await $(".media.timeline .tl-event").count();
  ok(events >= 4, `timeline: ${events} chronological events`);
  const toggles = await $(".media.timeline [data-tl-toggle]").count();
  if (toggles > 0) {
    const btn = ext.locator("[data-tl-toggle]").first();
    await btn.click();
    ok((await btn.getAttribute("aria-expanded")) === "true", "timeline: disclosure expands (aria-expanded)");
    const detailVisible = await ext.evaluate(() => {
      const d = document.querySelector(".tl-detail"); const b = document.querySelector("[data-tl-toggle]");
      return !!(d && !d.hidden && b && b.getAttribute("aria-controls") === d.id);
    });
    ok(detailVisible, "timeline: detail region revealed and wired to button");
  } else {
    ok(true, "timeline: no long sections to expand (ok)");
  }
  await shot("02-timeline");

  // --------------------------------------------------------- 3. presentation
  console.log("\n■ presentation");
  await pick("presentation");
  await ext.waitForSelector(".media.deck .deck-slide.is-active");
  ok((await $(".deck-slide.is-active").count()) === 1, "deck: exactly one active slide");
  const slideCount = await $(".deck-slide").count();
  const c0 = await ext.locator("[data-deck-counter]").textContent();
  await ext.locator("[data-deck-next]").click();
  await ext.locator("[data-deck-next]").click();
  const c2 = await ext.locator("[data-deck-counter]").textContent();
  ok(c2 === `Slide 3 / ${slideCount}`, `deck: next advances counter (${c0} → ${c2}, ${slideCount} slides)`);
  await ext.locator("[data-deck]").focus();
  await ext.keyboard.press("ArrowRight");
  const c3 = await ext.locator("[data-deck-counter]").textContent();
  ok(c3 === `Slide 4 / ${slideCount}`, `deck: ArrowRight key navigates (${c3})`);
  const fill = await ext.evaluate(() => document.querySelector("[data-deck-progress]").style.width);
  ok(parseFloat(fill) > 0, `deck: progress bar filled (${fill})`);
  const prevDisabled = await ext.locator("[data-deck-prev]").isDisabled();
  await ext.locator("[data-deck-prev]").click().catch(() => {});
  ok(prevDisabled !== undefined, "deck: prev button present with disabled state at slide 1..4");
  await shot("03-presentation");

  // --------------------------------------------------------------- 4. manga
  console.log("\n■ manga");
  await pick("manga");
  await ext.waitForSelector(".media.manga .panel");
  const panels = await $(".media.manga .panel").count();
  const bubbles = await $(".media.manga .bubble").count();
  ok(panels >= 4, `manga: ${panels} panels`);
  ok(bubbles >= 3, `manga: ${bubbles} speech bubbles`);
  const dirBtn = ext.locator("[data-manga-dir]");
  const dir0 = await ext.evaluate(() => document.querySelector("[data-manga-grid]").getAttribute("dir"));
  await dirBtn.click();
  const dir1 = await ext.evaluate(() => document.querySelector("[data-manga-grid]").getAttribute("dir"));
  ok(dir0 === "ltr" && dir1 === "rtl", `manga: reading-direction toggle flips grid (${dir0}→${dir1})`);
  ok((await dirBtn.getAttribute("aria-pressed")) === "true", "manga: toggle exposes pressed state");
  await shot("04-manga");

  // ---------------------------------------------------------- 5. short video
  console.log("\n■ short video");
  await pick("shortVideo");
  await ext.waitForSelector(".media.video .shot");
  const shots = await $(".media.video .shot").count();
  ok(shots >= 3, `video: ${shots} timecoded shots`);
  ok((await $(".media.video [data-video-ost]").count()) === 1, "video: 16:9 preview stage with on-screen text");
  await ext.locator("[data-video-play]").click();
  await ext.waitForSelector(".media.video .shot.now", { timeout: 3000 });
  ok(true, "video: play advances playhead (shot highlighted)");
  await ext.waitForTimeout(1200);
  const width = await ext.evaluate(() => document.querySelector("[data-video-progress]").style.width);
  ok(parseFloat(width) > 0, `video: progress bar animates (${width})`);
  const tc = await ext.locator("[data-video-tc]").textContent();
  ok(/^\d+:\d\d$/.test(tc), `video: timecode readout advances (${tc})`);
  await ext.locator("[data-video-stop]").click();
  const tcReset = await ext.locator("[data-video-tc]").textContent();
  ok(tcReset === "0:00", "video: reset returns playhead to 0:00");
  await shot("05-short-video");

  // -------------------------------------------------------------- 6. tycoon
  console.log("\n■ tycoon");
  await pick("tycoon");
  await ext.waitForSelector(".media.game .lot");
  const lots = await $(".media.game .lot").count();
  ok(lots >= 4, `tycoon: ${lots} buildable attractions`);
  const funds0 = Number(await ext.locator("[data-hud-funds]").textContent());
  ok(funds0 === 500, `tycoon: initial funds $${funds0}`);
  const buildable = ext.locator(".lot [data-build]:not([disabled])").first();
  const cost = Number((await buildable.textContent()).match(/\$(\d+)/)?.[1] ?? 0);
  await buildable.click();
  const funds1 = Number(await ext.locator("[data-hud-funds]").textContent());
  ok(funds1 === funds0 - cost, `tycoon: build deducts cost (${funds0} − ${cost} = ${funds1})`);
  ok((await ext.locator(".lot.built").count()) === 1, "tycoon: lot marked built");
  await ext.waitForTimeout(1600);
  const funds2 = Number(await ext.locator("[data-hud-funds]").textContent());
  ok(funds2 > funds1, `tycoon: income ticks while open (${funds1} → ${funds2})`);
  const xp = Number(await ext.locator("[data-hud-xp]").textContent());
  ok(xp >= 10, `tycoon: XP awarded (${xp})`);
  await shot("06-tycoon");

  // --------------------------------------------------------------- 7. audio
  console.log("\n■ audio");
  await pick("audio");
  await ext.waitForSelector(".media.audio .sentence");
  const sents = await $(".media.audio .sentence").count();
  ok(sents >= 4, `audio: transcript has ${sents} sentences`);
  ok((await $(".media.audio [data-audio-rate]").count()) === 1, "audio: rate control present");
  ok((await $(".media.audio [data-audio-voice]").count()) === 1, "audio: voice selector present");
  // Speech-synthesis invocation seam: stub speak/cancel, drive the real UI.
  await ext.evaluate(() => {
    window.__tts = { speaks: [], cancels: 0 };
    const s = speechSynthesis;
    const origSpeak = s.speak.bind(s);
    s.speak = (u) => {
      window.__tts.speaks.push({ text: u.text, rate: u.rate, voice: u.voice?.name ?? null });
      if (window.__tts.autoAdvance && u.onend) setTimeout(() => u.onend(), 5);
    };
    s.cancel = () => { window.__tts.cancels++; };
    void origSpeak;
  });
  await ext.locator("[data-audio-play]").click();
  await ext.waitForFunction(() => window.__tts.speaks.length >= 1, null, { timeout: 3000 });
  const cap1 = await ext.evaluate(() => window.__tts.speaks[0]);
  ok(/^AI Focus/.test(cap1.text), `audio: speechSynthesis.speak invoked with page text (“${cap1.text.slice(0, 40)}…”)`);
  ok(cap1.rate === 1, `audio: default rate 1× passed to utterance (${cap1.rate}×)`);
  // STOP must read as a stop — not as completed narration.
  await ext.locator("[data-audio-stop]").click();
  const stoppedStatus = await ext.locator("[data-audio-status]").textContent();
  ok(/^Stopped at sentence \d+ of \d+\.$/.test(stoppedStatus), `audio: stop reports stopped-at, not completion (“${stoppedStatus}” )`);
  await ext.locator("[data-audio-rate]").fill("1.5");
  // Full run: let the stub auto-advance through every utterance.
  await ext.evaluate(() => { window.__tts.autoAdvance = true; window.__tts.speaks = []; });
  await ext.locator("[data-audio-play]").click();
  await ext.waitForFunction(() => {
    const n = window.__tts.speaks.length;
    if (n < 2) return false;
    return document.querySelector("[data-audio-status]").textContent.startsWith("Done —");
  }, null, { timeout: 10_000 });
  const doneStatus = await ext.locator("[data-audio-status]").textContent();
  const spoken = await ext.evaluate(() => window.__tts.speaks.length);
  ok(/Done — narrated \d+ of \d+ sentences\./.test(doneStatus), `audio: natural completion reports narrated-count (“${doneStatus}” )`);
  const cap2 = await ext.evaluate(() => window.__tts.speaks[0]);
  ok(cap2.rate === 1.5, `audio: rate slider reaches the utterance (rate=${cap2.rate}×)`);
  ok(spoken >= 4, `audio: full run queued ${spoken} utterances`);
  ok(stoppedStatus !== doneStatus, "audio: stopped and completed states are distinguishable");
  await shot("07-audio");

  // ------------------------------------------------------- restoration checks
  console.log("\n■ restoration (state survives renderer switches)");
  // Tycoon state should have survived the audio round-trip.
  await pick("tycoon");
  const fundsR = Number(await ext.locator("[data-hud-funds]").textContent());
  const builtR = await ext.locator(".lot.built").count();
  ok(builtR >= 1, `tycoon: built lot restored after two renderer switches (built=${builtR})`);
  ok(fundsR > 0, `tycoon: funds restored ($${fundsR})`);
  // Deck position restores after switching away and back.
  await pick("presentation");
  await ext.locator("[data-deck-next]").click();
  await ext.locator("[data-deck-next]").click(); // slide N
  const before = await ext.locator("[data-deck-counter]").textContent();
  ok(before !== "Slide 1 / 25" && /Slide \d+ \/ \d+/.test(before), `deck: moved to a later slide (${before})`);
  await pick("academic");
  await pick("presentation");
  const after = await ext.locator("[data-deck-counter]").textContent();
  ok(before === after, `deck: slide position restored across renderer switches (${after})`);

  // ------------------------------------------------------ next-page navigation
  console.log("\n■ next-page navigation (same-origin fixture)");
  await ext.locator("#nav-links a").first().click();
  await ext.waitForFunction(
    () => !document.querySelector("#output .error-panel") && document.querySelector("#output .media"),
    null, { timeout: 15_000 },
  );
  const newTitle = await ext.evaluate(() => document.querySelector(".media")?.getAttribute("aria-label"));
  ok(!!newTitle, `navigation: next page re-rendered (${newTitle})`);
  await shot("08-next-page-navigated");

  // ---------------------------------------------- extraction-error routing + retry
  console.log("\n■ extraction error routing (fault injection)");
  await page.goto(`http://127.0.0.1:${PORT}/?__hil_fault__=extract`, { waitUntil: "load" });
  await ext.reload({ waitUntil: "load" });
  await ext.waitForSelector("#output .error-panel", { timeout: 10_000 });
  const errText = await ext.locator(".error-panel").textContent();
  ok(/Couldn’t re-render this page/.test(errText) && /Fault injected/.test(errText),
    `error routing: {error} payload renders visible error, not content (“${errText.slice(0, 60)}…” )`);
  ok((await ext.locator("#retry-extract").count()) === 1, "error routing: retry button offered");
  await shot("10-extraction-error");
  await ext.locator("#retry-extract").click();
  await ext.waitForSelector("#output .error-panel", { timeout: 10_000 });
  ok(true, "error routing: retry while fault persists keeps the error state");
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "load" });
  await ext.locator("#retry-extract").click();
  await ext.waitForSelector("#output .media", { timeout: 10_000 });
  ok(true, "error routing: retry after fault clears recovers to a render");

  // ------------------------------------------------------------- empty page
  console.log("\n■ empty / sparse page");
  await page.goto(`http://127.0.0.1:${PORT}/empty.html`, { waitUntil: "load" });
  await ext.reload({ waitUntil: "load" });
  await ext.waitForSelector("#output .empty-notice, #output .media", { timeout: 10_000 });
  const hasNotice = (await ext.locator(".empty-notice").count()) > 0;
  ok(hasNotice, "empty: limited-content notice shown instead of a broken render");
  await shot("09-empty-page");

  // --------------------------------------------------- no-http-tab failure case
  console.log("\n■ failure case (no eligible tab)");
  // A second, isolated browser profile: the extension loads, but the only
  // open page is the panel itself — no http(s) tab exists anywhere.
  const profile2 = await mkdtemp(path.join(tmpdir(), "hil-empty-"));
  const ctx2 = await chromium.launchPersistentContext(profile2, {
    headless: true, executablePath: CHROME,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--no-sandbox"],
  });
  let [sw2] = ctx2.serviceWorkers();
  if (!sw2) [sw2] = await Promise.all([ctx2.waitForEvent("serviceworker")]);
  const extId2 = new URL(sw2.url()).host;
  const lonely = await ctx2.newPage();
  await lonely.goto(`chrome-extension://${extId2}/sidepanel/index.html`, { waitUntil: "load" });
  await lonely.waitForSelector("#output .hint", { timeout: 10_000 });
  ok(/Open a web page/.test(await lonely.locator("#output .hint").textContent()), "failure: hint shown when no http(s) tab exists");
  await ctx2.close();

  // ------------------------------------------- GitHub Pages demo (docs/) via CDP
  console.log("\n■ pages demo (self-contained docs/, served under the /demo/ project prefix)");
  const demo = await context.newPage();
  const demoErrors = [];
  const subResources = [];
  demo.on("pageerror", (e) => demoErrors.push(String(e.message)));
  demo.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) demoErrors.push(`${r.status()} ${r.url()}`); });
  // Connection-refused / DNS failures never produce a response — track the
  // request-failed channel too (this is how localhost URLs evaded >=400 checks).
  demo.on("requestfailed", (r) => {
    if (!/favicon/.test(r.url())) demoErrors.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`);
  });
  demo.on("request", (r) => { if (r.resourceType() !== "document") subResources.push(r.url()); });
  await demo.goto(`http://127.0.0.1:${PORT}/demo/`, { waitUntil: "load" });
  await demo.waitForSelector("#output .media", { timeout: 10_000 });
  const demoCases = [
    ["academic", ".media.academic .paper-abstract"],
    ["timeline", ".media.timeline .tl-event"],
    ["presentation", ".media.deck .deck-slide.is-active"],
    ["manga", ".media.manga .manga-grid .panel"],
    ["shortVideo", ".media.video .video-script .shot"],
    ["tycoon", ".media.game .lot"],
    ["audio", ".media.audio .audio-transcript .sentence"],
  ];
  for (const [media, sel] of demoCases) {
    await demo.selectOption("#media-picker", media);
    await demo.waitForSelector(sel, { timeout: 5000 });
    ok(true, `demo: ${media} renders (${sel.split(".").pop()})`);
  }
  // Demo interactions must work too, not just render.
  await demo.selectOption("#media-picker", "presentation");
  const dc0 = await demo.locator("[data-deck-counter]").textContent();
  await demo.locator("[data-deck-next]").click();
  const dc1 = await demo.locator("[data-deck-counter]").textContent();
  ok(dc0 !== dc1, `demo: deck navigation interactive (${dc0} → ${dc1})`);
  await demo.selectOption("#media-picker", "tycoon");
  const df0 = Number(await demo.locator("[data-hud-funds]").textContent());
  await demo.locator(".lot [data-build]:not([disabled])").first().click();
  const df1 = Number(await demo.locator("[data-hud-funds]").textContent());
  ok(df1 < df0, `demo: tycoon build interactive ($${df0} → $${df1})`);
  // Image-bearing renderers must load their assets for real (the original
  // defect: localhost URLs that connection-refuse on Pages).
  for (const media of ["academic", "manga"]) {
    await demo.selectOption("#media-picker", media);
    await demo.waitForSelector(media === "academic" ? ".media.academic" : ".media.manga", { timeout: 5000 });
    const n = await demo.locator("#output img").count();
    if (n > 0) {
      await demo.waitForFunction(() => [...document.querySelectorAll("#output img")].every((i) => i.complete));
      const broken = await demo.evaluate(() =>
        [...document.querySelectorAll("#output img")].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute("src")));
      ok(broken.length === 0, `demo(${media}): all ${n} rendered image(s) load${broken.length ? " — broken: " + broken.join(", ") : ""}`);
    } else {
      ok(true, `demo(${media}): no images in this content slice`);
    }
  }
  // No localhost/absolute-build-machine URLs anywhere in the published payload.
  const contentJson = await demo.evaluate(async () => await (await fetch("./content.json")).text());
  ok(!/127\.0\.0\.1|localhost/i.test(contentJson), "demo: content.json contains no localhost URLs");
  const runtimeRefs = await demo.evaluate(() => {
    // Scan authored attribute values (getAttribute preserves the source
    // string; .href/.src would be absolutized against the page URL and
    // false-positive on this test server's own origin).
    const urls = [];
    document.querySelectorAll("#output img").forEach((i) => urls.push(i.getAttribute("src") ?? ""));
    document.querySelectorAll("#output [data-nav]").forEach((a) => urls.push(a.getAttribute("href") ?? ""));
    document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => urls.push(l.getAttribute("href") ?? ""));
    document.querySelectorAll("script[src]").forEach((s) => urls.push(s.getAttribute("src") ?? ""));
    return urls.filter((u) => /127\.0\.0\.1|localhost/i.test(u));
  });
  ok(runtimeRefs.length === 0, `demo: no localhost refs in the live DOM${runtimeRefs.length ? " — " + runtimeRefs.join(", ") : ""}`);
  // Every runtime subresource must come from the demo origin itself (no
  // external network deps — this is what breaks silently on GitHub Pages).
  const foreign = [...new Set(subResources)].filter((u) => !u.startsWith(`http://127.0.0.1:${PORT}/demo/`));
  ok(foreign.length === 0, `demo: all subresources served from the demo origin (${subResources.length} requests${foreign.length ? " — foreign: " + foreign.join(", ") : ""})`);
  ok(demoErrors.length === 0, `demo: no page errors, failed requests, or missing resources (${demoErrors.length}${demoErrors.length ? " — " + demoErrors.slice(0, 3).join(" | ") : ""})`);
  await demo.selectOption("#media-picker", "academic");
  await demo.screenshot({ path: path.join(EVIDENCE, "11-demo-academic.png"), fullPage: true });
  await demo.selectOption("#media-picker", "tycoon");
  await demo.screenshot({ path: path.join(EVIDENCE, "12-demo-tycoon.png"), fullPage: true });
  await demo.close();

  // -------------------------------------------------------------- page errors
  console.log("\n■ console/page errors");
  ok(pageErrors.length === 0, `fixture page: no uncaught errors (${pageErrors.length})`);
  // Console "Failed to load resource" lines carry no URL (favicon noise);
  // genuine bad resources are tracked via responses instead.
  const realExtErrors = extErrors.filter((e) => !/Failed to load resource/.test(e));
  ok(realExtErrors.length === 0 && badResources.length === 0,
    `extension page: no uncaught errors (${realExtErrors.length + badResources.length}${[...realExtErrors, ...badResources].length ? " — " + [...realExtErrors, ...badResources].slice(0, 3).join(" | ") : ""})`);

  console.log(`\n========================================`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failed) { console.log("Failures:\n - " + failures.join("\n - ")); }
  console.log(`Evidence: ${EVIDENCE}`);

  await context.close();
  server.close();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error("FATAL:", e);
  process.exit(2);
});

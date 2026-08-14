# How I Learn

A Chrome extension that re-renders any website in the media type you learn
best, inspired by the "how I learn" post (rollercoaster-tycoon-style demos
for concepts).

## Media types

Each renderer is a genuinely distinct medium — not a reskin — with its own
layout, interaction model, and (where relevant) persisted state:

| Renderer | What you get |
|---|---|
| **Academic paper** | Two-column scholarly serif layout: abstract, derived keywords, numbered sections, figures, references from page links |
| **Timeline** | Vertical chronology with time markers (years/dates parsed from the text), alternating cards, per-event disclosures |
| **Presentation** | Real deck: one slide at a time, prev/next buttons, ←/→ keyboard nav, slide counter, progress bar, presenter notes toggle, aria-live announcements |
| **Manga panels** | Grid of panels with varied sizes, speech bubbles from sentences, halftone art + SFX chips, and a left-to-right ⇄ right-to-left reading toggle |
| **Short video** | Timed storyboard: 16:9 preview stage, playhead that animates through shots, per-shot timecodes/visuals/VO/on-screen text, animated progress bar |
| **Tycoon game** | Park economy: HUD (funds/visitors/XP/level), buildable attractions from sections (cost/appeal from section length), upgrades, per-second income tick, win state, restart |
| **Audio summary** | `speechSynthesis` narration with play/pause/stop, rate slider, voice picker, live status, and a sentence-synced transcript |

Interactive state (deck position, park funds/buildings, reading direction,
audio preferences) persists per URL in `localStorage` and **survives
renderer switches and pop-outs**.

## Load it

1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `extension/` folder.
2. Open any page — or serve the included fixture (a snapshot of the real [aifoc.us](https://aifoc.us/)) and open it:
   ```sh
   cd extension/fixture && python3 -m http.server 8791
   # open http://127.0.0.1:8791/
   ```
3. Click the toolbar icon to open the side panel; pick a media type; the page re-renders.
4. **Next pages** lists same-origin links — clicking one navigates + re-renders. **⤢** pops out to full screen.

## Fixture

`extension/fixture/aifoc/` is a **curated, dated content snapshot** of
[aifoc.us](https://aifoc.us/) (2026-08-14): homepage + 3 essays + author page
+ the two images the renderers use. Third-party scripts removed, absolute
URLs localized; referenced-but-unused first-party resources are deliberately
omitted. Full provenance, per-page source URLs, transforms, and SHA-256
checksums in `extension/fixture/README.md` + `extension/fixture/SHA256SUMS`.

## Demo

`docs/` is a self-contained GitHub Pages demo (no extension, no network): the
same chrome-free renderers + wiring running against an extracted content
model committed as `docs/content.json`. All seven transforms are switchable
and interactive. Rebuild with `npm run build:demo`.

## Test

```sh
npm install        # installs playwright-core (devDependency, lockfile committed)

npm test           # renderer + validation unit tests (Deno, offline, no browser)

npm run test:e2e   # full acceptance: real headless Chrome over CDP with the
                   # unpacked extension (--disable-extensions-except/--load-extension),
                   # aifoc snapshot fixture served locally, all 7 renderers driven
                   # + asserted (incl. speechSynthesis seam, stopped-vs-completed
                   # narration, extraction-error routing via fault injection,
                   # restoration, next-page nav, empty + no-tab failure cases),
                   # plus CDP checks of the GitHub Pages demo. Screenshots → evidence/.

npm run build:demo # regenerate docs/ (Pages demo) from the fixture snapshot
```

Chrome discovery for the e2e/demo scripts: `$HIL_CHROME` → `$CHROME_PATH` →
playwright-core's pinned Chromium (`npx playwright@1.62 install chromium`)
→ any `chromium-*` under `~/.cache/ms-playwright` → system Chrome/Chromium.
Fixture server port override: `$HIL_PORT` (default 8791).

Latest run: see `evidence/<date>/acceptance-run.log`.

## Architecture

- `content-script/extract.js` — extracts a normalized content model (title, headings, paragraphs, images, links, byline, date) from any page, with de-duplication, nav/boilerplate filtering, and never-throw guarantees. Error payloads (`{error}`) are routed by `lib/validate.js` to a visible error/retry state — never rendered as content.
- `renderers/renderers.js` — pure `(content) → HTML` functions; all interactivity is wired via `data-*` hooks. Unit-testable, no chrome.* access.
- `sidepanel/wiring.js` — chrome-free interaction + state layer (renderer dispatch, per-URL localStorage state, deck/storyboard/tycoon/speech engines), shared verbatim with the Pages demo.
- `sidepanel/app.js` — chrome.* concerns only: tab discovery (panel, popped-out window, or extension tab), extraction with inject-fallback, visible error panel with retry, auto re-render on navigation.
- A11y follows the modern-web guidance: landmarks, native buttons/labels, `aria-expanded` disclosures (not `<details>`, so headings stay reachable), `role="status"`/`aria-live` for async state, `role="progressbar"` with values, visually-hidden labels for icon buttons.
- Generative seams (model-drawn manga art, real TTS voice, voiced video) are documented in-renderer; today's output is fully deterministic.

## Limitations

- Cross-origin "next pages" re-render via tab navigation, not fetch (the extractor runs in the page).
- The audio voice list depends on the OS/browser speech voices; the invocation seam is asserted in tests via a speechSynthesis stub.

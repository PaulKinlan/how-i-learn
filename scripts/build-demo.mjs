// build-demo.mjs — regenerate the self-contained GitHub Pages demo in docs/.
//
// 1. Serves extension/fixture (the aifoc.us snapshot) on a local port.
// 2. Opens it in headless Chrome, injects content-script/extract.js into the
//    page (MAIN world), and dumps window.__hilExtract() → docs/content.json.
// 3. Copies the chrome-free modules (renderers.js, wiring.js, style.css)
//    into docs/ so the demo never references the extension directory.
//
// Run: npm run build:demo   (requires a local Chrome; see scripts/find-chrome.mjs)

import { createServer } from "node:http";
import { readFile, writeFile, copyFile, rm, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { findChrome } from "./find-chrome.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const EXT = path.join(ROOT, "extension");
const DOCS = path.join(ROOT, "docs");
const PORT = Number(process.env.HIL_DEMO_PORT ?? 8898);

const MIME = { ".html": "text/html", ".png": "image/png", ".jpeg": "image/jpeg", ".md": "text/markdown" };

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = path.join(EXT, "fixture", "aifoc", p === "/" ? "/index.html" : p);
    const st = await stat(file).catch(() => null);
    if (st?.isDirectory()) file = path.join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404); res.end("not found");
  }
});

async function main() {
  await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
  const browser = await chromium.launch({ headless: true, executablePath: findChrome(), args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "load" });
  // extract.js is a content script; injected here into the MAIN world where
  // it exposes window.__hilExtract (its chrome.* listener self-guards).
  await page.addScriptTag({ path: path.join(EXT, "content-script", "extract.js") });
  const content = await page.evaluate(() => window.__hilExtract());
  await browser.close();
  server.close();

  if (!content?.paragraphs?.length || !content?.headings?.length) {
    throw new Error("Extraction came back empty — refusing to publish an empty demo");
  }

  const ORIGIN = `http://127.0.0.1:${PORT}`;
  const CANONICAL = "https://aifoc.us";

  // ---- localize the content model so docs/ is self-contained ----------
  // Images from the local fixture server are copied into docs/assets and
  // rewritten to relative URLs (work under any Pages project prefix).
  // Local-origin links are rewritten to the canonical live aifoc.us URLs.
  // url/origin metadata is rewritten to the canonical site.
  await mkdir(path.join(DOCS, "assets"), { recursive: true });
  const images = [];
  const assetCopies = [];
  for (const img of content.images ?? []) {
    if (!img.startsWith(`${ORIGIN}/`)) { images.push(img); continue; } // already external
    const rel = decodeURIComponent(img.slice(ORIGIN.length + 1)); // e.g. images/x.png
    const base = path.basename(rel);
    const src = path.join(EXT, "fixture", "aifoc", rel);
    if (!(await stat(src).catch(() => null))) {
      // referenced asset missing from the snapshot — drop it rather than ship a dead URL
      console.warn(`demo build: dropping missing fixture asset ${rel}`);
      continue;
    }
    assetCopies.push([src, path.join(DOCS, "assets", base)]);
    images.push(`assets/${base}`);
  }
  const links = (content.links ?? []).map((l) => ({
    ...l,
    href: l.href.startsWith(`${ORIGIN}/`) ? CANONICAL + l.href.slice(ORIGIN.length) : l.href,
  }));
  const localized = {
    ...content,
    url: content.url?.startsWith(ORIGIN) ? CANONICAL + content.url.slice(ORIGIN.length) : content.url,
    origin: content.origin === ORIGIN ? CANONICAL : content.origin,
    images,
    links,
  };
  // Hard guard: never publish a demo that still points at the build machine.
  if (/127\.0\.0\.1|localhost/i.test(JSON.stringify(localized))) {
    throw new Error("demo build produced localhost URLs — refusing to publish");
  }

  // Fresh docs dir with the shared chrome-free assets.
  await rm(DOCS, { recursive: true, force: true });
  await mkdir(path.join(DOCS, "assets"), { recursive: true });
  for (const [src, dest] of assetCopies) await copyFile(src, dest);
  await copyFile(path.join(EXT, "renderers", "renderers.js"), path.join(DOCS, "renderers.js"));
  await copyFile(path.join(EXT, "sidepanel", "wiring.js"), path.join(DOCS, "wiring.js"));
  // docs/ is flat: retarget the extension-layout import to the sibling copy.
  const wiringSrc = await readFile(path.join(DOCS, "wiring.js"), "utf8");
  await writeFile(path.join(DOCS, "wiring.js"), wiringSrc.replace("../renderers/renderers.js", "./renderers.js"));
  await copyFile(path.join(EXT, "sidepanel", "style.css"), path.join(DOCS, "style.css"));
  await copyFile(path.join(EXT, "sidepanel", "demo.js"), path.join(DOCS, "demo.js"));
  await copyFile(path.join(EXT, "sidepanel", "index.demo.html"), path.join(DOCS, "index.html"));
  await writeFile(path.join(DOCS, "content.json"), JSON.stringify(localized, null, 2));

  console.log(`docs/ demo rebuilt — ${localized.headings.length} headings, ${localized.paragraphs.length} paragraphs from “${localized.title}”, ${localized.images.length} local asset(s)`);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });

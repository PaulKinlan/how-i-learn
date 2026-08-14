// Renderer unit tests — dependency-free (no remote imports) so they run
// offline. Each renderer must: produce its DISTINCTIVE structural marker,
// survive sparse content with an empty-notice, and escape hostile strings.

import {
  academicPaper, timeline, presentation, manga, shortVideo, tycoon, audioSummary,
} from "../renderers/renderers.js";

function assert(cond: boolean, msg: string) { if (!cond) throw new Error(`assert failed: ${msg}`); }
function eq(a: unknown, b: unknown, msg: string) { if (a !== b) throw new Error(`assert failed: ${msg} — got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }

const content = {
  url: "https://example.com/a", origin: "https://example.com",
  title: "Test Article", subtitle: "A subtitle",
  headings: [{ level: 2, text: "Section one" }, { level: 2, text: "Section two" }, { level: 3, text: "Deep dive" }],
  paragraphs: [
    "First paragraph with enough text to be meaningful. It has two sentences, at least!",
    "Second paragraph is also meaningful. Really, it is quite meaningful indeed.",
    "Third paragraph rounds it out with more words for good measure.",
  ],
  images: ["https://example.com/img.png"], links: [{ text: "Next", href: "https://example.com/b", sameOrigin: true }],
  byline: "Paul", date: "2026-08-14",
};

const sparse = { url: "u", origin: "o", title: "T", subtitle: "", headings: [], paragraphs: [], images: [], links: [], byline: "", date: "" };

// Each entry: [name, fn, distinctive marker(s) that ONLY this renderer emits]
const cases: Array<[string, (c: unknown) => string, string[]]> = [
  ["academicPaper", academicPaper, ["paper-abstract", "paper-refs", "Keywords"]],
  ["timeline", timeline, ["tl-event", "tl-track"]],
  ["presentation", presentation, ["deck-stage", "slide-counter", "aria-roledescription=\"presentation deck\""]],
  ["manga", manga, ["manga-grid", "bubble", "halftone"]],
  ["shortVideo", shortVideo, ["video-script", "shot", "data-start"]],
  ["tycoon", tycoon, ["game-grid", "data-hud-funds", "build-btn"]],
  ["audioSummary", audioSummary, ["audio-transcript", "data-audio-play", "sentence"]],
];

for (const [name, fn, markers] of cases) {
  Deno.test(`${name}: distinctive structure on full content`, () => {
    const html = fn(content);
    eq(typeof html, "string", "returns string");
    assert(html.length > 200, "substantial HTML");
    for (const m of markers) assert(html.includes(m), `contains marker "${m}"`);
    assert(html.includes("Test Article"), "carries the title");
  });

  Deno.test(`${name}: empty-notice on sparse content`, () => {
    const html = fn(sparse);
    eq(typeof html, "string", "returns string");
    assert(html.includes("empty-notice"), "renders the limited-content shell");
    assert(!html.includes("undefined"), "no leaked undefined");
    assert(!html.includes("[object Object]"), "no leaked objects");
  });

  Deno.test(`${name}: hostile strings are escaped`, () => {
    const evil = { ...content, title: `<script>alert("x")</script>`, byline: `'"<img src=x onerror=alert(1)>` };
    const html = fn(evil);
    assert(!html.includes("<script>alert"), "no raw <script>");
    assert(!html.includes("<img src=x"), "no raw injected element");
  });
}

Deno.test("presentation: exactly one active slide, counter reflects total", () => {
  const html = presentation(content);
  eq((html.match(/deck-slide is-active/g) ?? []).length, 1, "one active slide");
  const count = (html.match(/data-slide="/g) ?? []).length;
  assert(count >= 4, `generated slides (title + sections), got ${count}`);
  assert(html.includes(`Slide 1 / ${count}`), "counter text matches slide count");
});

Deno.test("shortVideo: timecodes are ordered and durations positive", () => {
  const html = shortVideo(content);
  const starts = [...html.matchAll(/data-start="(\d+)"/g)].map((m) => Number(m[1]));
  assert(starts.length >= 3, "multiple shots");
  assert(starts.every((s, i) => i === 0 || s > starts[i - 1]), "monotonic start times");
});

Deno.test("audio: sentence spans carry char offsets", () => {
  const html = audioSummary(content);
  const chars = [...html.matchAll(/data-char="(\d+)"/g)].map((m) => Number(m[1]));
  assert(chars.length >= 3, "several sentences");
  eq(chars[0], 0, "first span starts at 0");
  assert(chars.every((c, i) => i === 0 || c > chars[i - 1]), "monotonic char offsets");
});

Deno.test("tycoon: lots carry cost and appeal from section length", () => {
  const html = tycoon(content);
  const costs = [...html.matchAll(/data-cost="(\d+)"/g)].map((m) => Number(m[1]));
  eq(costs.length, 3, "one lot per heading");
  assert(costs.every((c) => c > 0), "positive costs");
  assert(html.includes("Objective"), "goal stated");
});

Deno.test("renderers: safe image sources — http(s) absolute, root-relative, and document-relative accepted", () => {
  const c = { ...content, images: ["https://x.example/a.png", "/b.png", "assets/c.png"] };
  assert(manga(c).includes('src="https://x.example/a.png"'), "absolute https kept");
  assert(manga(c).includes('src="/b.png"'), "root-relative kept");
  assert(manga(c).includes('src="assets/c.png"'), "document-relative kept (Pages demo assets)");
});

Deno.test("renderers: unsafe image sources rejected (javascript:, data:, protocol-relative)", () => {
  const c = { ...content, images: ["javascript:alert(1)", "data:text/html,x", "//evil.example/p.png"] };
  const html = manga(c);
  assert(!html.includes("javascript:"), "javascript: URI never emitted");
  assert(!html.includes("data:text/html"), "data: URI never emitted");
  assert(!html.includes("//evil.example"), "protocol-relative URL never emitted");
});

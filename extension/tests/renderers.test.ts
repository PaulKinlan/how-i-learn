// Renderer unit tests — each renderer must accept a content model and return
// non-empty HTML without throwing on sparse input.
import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import {
  academicPaper, timeline, presentation, manga, shortVideo, tycoon, audioSummary,
} from "../renderers/renderers.js";

const content = {
  url: "https://example.com/a", origin: "https://example.com",
  title: "Test Article", subtitle: "A subtitle",
  headings: [{ level: 2, text: "Section one" }, { level: 2, text: "Section two" }],
  paragraphs: ["First paragraph with enough text to be meaningful.", "Second paragraph also meaningful."],
  images: ["https://example.com/img.png"], links: [{ text: "Next", href: "https://example.com/b", sameOrigin: true }],
  byline: "Paul", date: "2026-08-14",
};

const sparse = { url: "u", origin: "o", title: "T", subtitle: "", headings: [], paragraphs: [], images: [], links: [], byline: "", date: "" };

for (const [name, fn] of [
  ["academicPaper", academicPaper], ["timeline", timeline], ["presentation", presentation],
  ["manga", manga], ["shortVideo", shortVideo], ["tycoon", tycoon], ["audioSummary", audioSummary],
]) {
  Deno.test(`renderer ${name} returns HTML for full content`, () => {
    const html = fn(content);
    assertEquals(typeof html, "string");
    assertEquals(html.length > 20, true);
    assertEquals(html.includes(content.title), true);
  });
  Deno.test(`renderer ${name} handles sparse content`, () => {
    const html = fn(sparse);
    assertEquals(typeof html, "string");
    assertEquals(html.length > 0, true);
  });
}

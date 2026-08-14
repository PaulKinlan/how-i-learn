// Unit tests for the extraction→rendering guard (lib/validate.js).

import { validateContent } from "../lib/validate.js";

function assert(cond: boolean, msg: string) { if (!cond) throw new Error(`assert failed: ${msg}`); }
function throws(fn: () => unknown, msg: string) {
  try { fn(); } catch { return; }
  throw new Error(`assert failed (expected throw): ${msg}`);
}

const good = {
  url: "https://example.com/a", origin: "https://example.com", title: "T",
  subtitle: "", headings: [], paragraphs: [], images: [], links: [], byline: "", date: "",
};

Deno.test("validate: accepts a well-formed content model", () => {
  assert(validateContent(good) === good, "returns the model untouched");
});

Deno.test("validate: rejects the content-script error payload", () => {
  throws(() => validateContent({ ...good, error: "Fault injected: extraction disabled" }),
    "{error} must route to the error path, not render");
});

Deno.test("validate: rejects null/undefined/non-object", () => {
  throws(() => validateContent(null), "null rejected");
  throws(() => validateContent(undefined), "undefined rejected");
  throws(() => validateContent("html" as unknown as typeof good), "string rejected");
});

Deno.test("validate: rejects malformed shapes", () => {
  throws(() => validateContent({ ...good, paragraphs: "none" }), "non-array paragraphs rejected");
  throws(() => validateContent({ ...good, headings: {} }), "non-array headings rejected");
  throws(() => validateContent({ ...good, title: 42 }), "non-string title rejected");
});

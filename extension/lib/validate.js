// validate.js — guard between extraction and rendering.
//
// The content script can reply with `{error: …}` (extraction fault), with
// nothing, or with malformed payloads; none of those may be treated as a
// renderable content model. Pure module — unit tested.

export function validateContent(content) {
  if (content == null) throw new Error("Extraction returned nothing");
  if (typeof content !== "object") throw new Error("Extraction returned a non-object");
  if (content.error) throw new Error(String(content.error));
  if (!Array.isArray(content.paragraphs) || !Array.isArray(content.headings)) {
    throw new Error("Extraction returned malformed content");
  }
  if (typeof content.title !== "string") throw new Error("Extraction returned malformed content");
  return content;
}

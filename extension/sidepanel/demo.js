// demo.js — GitHub Pages driver for the How I Learn renderers.
// Chrome-free: loads the extracted content model from content.json and
// renders it through the same wiring the extension side panel uses.

import { createSurface } from "./wiring.js";

const picker = document.getElementById("media-picker");
const output = document.getElementById("output");

const surface = createSurface(output, {
  navigate: (url) => window.open(url, "_blank", "noopener"),
});

let content = null;

async function boot() {
  try {
    const res = await fetch("./content.json");
    if (!res.ok) throw new Error(`content.json → HTTP ${res.status}`);
    content = await res.json();
  } catch (e) {
    output.innerHTML = `<div class="error-panel" role="alert"><strong>Demo content failed to load.</strong><p>${String(e.message ?? e).replace(/</g, "&lt;")}</p></div>`;
    return;
  }
  surface.render(content, picker.value || "academic");
}

picker.addEventListener("change", () => {
  if (content) surface.render(content, picker.value);
});

boot();

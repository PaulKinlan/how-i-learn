// Renderers: each takes a normalized content model and returns an HTML string
// (or a string-of-markup for the media type). Provider-agnostic; where a
// generative model would produce richer output, a stub + a documented seam
// marks the integration point.

// --- academic paper ---
export function academicPaper(c) {
  const paras = c.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("\n");
  const heads = c.headings.slice(0, 6)
    .map((h) => `<h${Math.min(h.level + 1, 4)}>${esc(h.text)}</h${Math.min(h.level + 1, 4)}>`)
    .join("\n");
  return `
  <article class="media academic">
    <header class="paper-title">${esc(c.title)}</header>
    ${c.byline ? `<div class="paper-byline">${esc(c.byline)}${c.date ? ` · ${esc(c.date)}` : ""}</div>` : ""}
    <div class="paper-abstract"><strong>Abstract.</strong> ${esc(c.paragraphs[0] || c.title)}</div>
    <div class="paper-body">${heads}${paras}</div>
    ${c.paragraphs.length > 1 ? `<div class="paper-refs"><strong>References</strong><ul>${c.links.slice(0, 6).map((l) => `<li>${esc(l.text)}</li>`).join("")}</ul></div>` : ""}
  </article>`;
}

// --- timeline ---
export function timeline(c) {
  const items = [c.title, ...c.headings.map((h) => h.text)]
    .filter(Boolean).slice(0, 12);
  return `
  <div class="media timeline">
    <h3>${esc(c.title)} — timeline</h3>
    <div class="timeline-track">${
    items.map((t, i) => `
      <div class="timeline-node" style="--i:${i}">
        <span class="dot"></span>
        <span class="tl-label">${esc(t)}</span>
      </div>`).join("")
  }</div>
  </div>`;
}

// --- presentation / deck ---
export function presentation(c) {
  const slides = [c.title, c.subtitle, ...c.headings.map((h) => h.text)]
    .filter(Boolean).slice(0, 10);
  return `
  <div class="media deck">
    ${slides.map((s, i) => `<section class="slide"><span class="slide-no">${i + 1}</span><h4>${esc(s)}</h4>${i === 0 && c.paragraphs[0] ? `<p>${esc(c.paragraphs[0].slice(0, 200))}</p>` : ""}</section>`).join("")}
  </div>`;
}

// --- manga / anime panels ---
export function manga(c) {
  const panels = [c.title, ...c.paragraphs.slice(0, 8)]
    .filter(Boolean).slice(0, 8);
  return `
  <div class="media manga">
    <h3>${esc(c.title)} — manga panels</h3>
    <div class="manga-grid">${
    panels.map((p, i) => `
      <figure class="panel">
        <div class="panel-art">${c.images[i] ? `<img src="${esc(c.images[i])}" alt="">` : `<span class="placeholder">panel ${i + 1}</span>`}</div>
        <figcaption>${esc(p.slice(0, 120))}</figcaption>
      </figure>`).join("")
  }</div>
    <p class="seam">Generative seam: a model would render each panel as art; this template renders text panels + real images.</p>
  </div>`;
}

// --- short-form video script ---
export function shortVideo(c) {
  const beats = [c.title, ...c.paragraphs.slice(0, 6)]
    .filter(Boolean).slice(0, 7);
  return `
  <div class="media video">
    <h3>${esc(c.title)} — short-video script</h3>
    <ol class="video-script">${
    beats.map((b, i) => `<li><span class="t">0:${(i * 4).toString().padStart(2, "0")}</span>${esc(b.slice(0, 160))}</li>`).join("")
  }</ol>
    <p class="seam">Generative seam: a model would produce b-roll + a voiceover MP4; this renders the shot list.</p>
  </div>`;
}

// --- tycoon / game view ---
export function tycoon(c) {
  const cards = [c.title, ...c.headings.map((h) => h.text)]
    .filter(Boolean).slice(0, 12);
  return `
  <div class="media game">
    <h3>${esc(c.title)} — build your own</h3>
    <div class="game-grid">${
    cards.map((t) => `
      <div class="game-tile"><span class="game-icon">▦</span><span>${esc(t)}</span></div>`).join("")
  }</div>
    <p class="seam">Generative seam: a model would turn these into interactive tycoon mechanics (click a tile to "build" it).</p>
  </div>`;
}

// --- audio summary ---
export function audioSummary(c) {
  const script = [c.title, c.subtitle, ...c.paragraphs.slice(0, 5)].join(". ");
  const plain = [c.title, c.subtitle, ...c.paragraphs.slice(0, 5)].join("\n\n");
  return `
  <div class="media audio">
    <h3>${esc(c.title)} — audio summary</h3>
    <button data-audio-play data-text="${escAttr(script.slice(0, 2000))}">▶ Listen</button>
    <button data-audio-stop>■ Stop</button>
    <pre class="audio-transcript">${esc(plain.slice(0, 1500))}</pre>
  </div>`;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[m]));
}
function escAttr(s) {
  return String(s ?? "").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

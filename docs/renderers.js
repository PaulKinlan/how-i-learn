// Renderers: each takes the normalized content model and returns an HTML
// string for that media type. Renderers are PURE (no DOM access, no chrome.*
// APIs) so they stay unit-testable; all interactivity is wired by
// sidepanel/app.js via data-* hooks, following the a11y guidance:
// native <button>/<label>/<output> elements, aria-expanded disclosure
// pattern (not <details>, so headings stay reachable), live regions for
// async state, and visually-hidden text where the visual design needs it.

// ---------------------------------------------------------------- helpers

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[m]));
}
function escAttr(s) { return esc(s); }

/** Split text into sentences (best effort, locale-tolerant). */
export function sentences(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?;])\s+(?=[A-Z0-9"“'(])/g)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

const words = (t) => String(t ?? "").trim().split(/\s+/).filter(Boolean).length;

/** Distribute paragraphs under headings, in document order.
 *  Para 0 is intro/abstract material; the rest are spread across headings. */
export function sectionsOf(c) {
  const heads = (c.headings ?? []).filter((h) => h && h.text);
  const paras = (c.paragraphs ?? []).filter(Boolean);
  const out = [];
  if (heads.length) {
    out.push({ heading: "", level: 0, paras: paras.slice(0, 1) });
    const rest = paras.slice(1);
    const per = Math.max(1, Math.ceil(rest.length / heads.length));
    heads.forEach((h, i) => out.push({ heading: h.text, level: h.level, paras: rest.slice(i * per, (i + 1) * per) }));
  } else {
    out.push({ heading: "", level: 0, paras });
  }
  return out.filter((s) => s.heading || s.paras.length);
}

/** Find chronological anchors (years) mentioned anywhere in the content. */
function yearsIn(c) {
  const hay = [c.date ?? "", ...(c.headings ?? []).map((h) => h.text), ...(c.paragraphs ?? [])].join(" ");
  const years = [...hay.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map((m) => m[1]);
  return years;
}

const hasContent = (c) => (c?.paragraphs?.length ?? 0) >= 2 || (c?.headings?.length ?? 0) >= 2;

/** Shared limited-content shell so every media type fails gracefully. */
export function emptyNotice(c, mediaLabel) {
  const links = (c?.links ?? []).slice(0, 6);
  return `
  <div class="empty-notice" role="note">
    <strong>Not enough content to render as ${esc(mediaLabel)}.</strong>
    <p>This page gave us ${esc(c?.title || "no title")}${c?.paragraphs?.length ? ` and ${c.paragraphs.length} short fragment(s)` : " and no article text"}. Try a page with article-length content, or pick another media type.</p>
    ${links.length ? `<p class="empty-links">Pages we did find here:<ul>${links.map((l) => `<li><a data-nav href="${escAttr(l.href)}">${esc(l.text || l.href)}</a></li>`).join("")}</ul></p>` : ""}
  </div>`;
}

const safeImages = (c) => (c?.images ?? []).filter((u) => {
  if (typeof u !== "string" || !u) return false;
  if (u.startsWith("//")) return false; // protocol-relative — scheme unknown
  if (/^[a-z][a-z0-9+.\-]*:/i.test(u)) return /^https?:/i.test(u); // schemes: http(s) only
  return true; // root-relative ("/a.png") or document-relative ("assets/a.png")
});

// ---------------------------------------------------------- 1. academic

const imgsOf = (c) => safeImages(c);

export function academicPaper(c) {
  if (!hasContent(c)) return `<article class="media academic">${emptyNotice(c, "an academic paper")}</article>`;
  const secs = sectionsOf(c);
  const abstract = (c.paragraphs[0] ?? c.title).slice(0, 600);
  const kw = [...new Set((c.title + " " + secs.map((s) => s.heading).join(" "))
    .toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/)
    .filter((w) => w.length > 4 && !["about", "there", "which", "their", "would", "could"].includes(w)))]
    .slice(0, 6);
  const imgs = safeImages(c);
  let fig = 0;
  const body = secs.filter((s) => s.heading).map((s, i) => `
      <section class="paper-sec">
        <h3><span class="sec-no">${i + 1}.</span> ${esc(s.heading)}</h3>
        ${s.paras.map((p) => `<p>${esc(p)}</p>`).join("")}
        ${imgs[fig] ? `<figure class="paper-fig"><img src="${escAttr(imgs[fig])}" alt=""><figcaption>Figure ${++fig}. Related visual from the source page.</figcaption></figure>` : ""}
      </section>`).join("");
  const refs = (c.links ?? []).slice(0, 8);
  return `
  <article class="media academic" aria-label="Academic paper rendering">
    <header class="paper-head">
      <div class="paper-journal">Re-rendered Preprint · How I Learn · vol. 0</div>
      <h2 class="paper-title">${esc(c.title)}</h2>
      ${c.byline || c.date ? `<p class="paper-byline">${esc(c.byline || "Unknown author")}${c.date ? ` · ${esc(c.date)}` : ""}</p>` : ""}
      <p class="paper-doi">Source: <span class="mono">${esc((c.url ?? "").slice(0, 90))}</span></p>
    </header>
    <div class="paper-abstract"><h3>Abstract</h3><p>${esc(abstract)}</p>${kw.length ? `<p class="paper-kw"><strong>Keywords:</strong> ${kw.map(esc).join("; ")}</p>` : ""}</div>
    <div class="paper-body">${body}</div>
    ${refs.length ? `<section class="paper-refs"><h3>References</h3><ol>${refs.map((r) => `<li><a data-nav href="${escAttr(r.href)}">${esc(r.text || r.href)}</a><span class="mono ref-url"> ${esc(String(r.href).slice(0, 60))}</span></li>`).join("")}</ol></section>` : ""}
    <footer class="paper-foot">Set in a two-column scholarly layout. Content verbatim from the source page.</footer>
  </article>`;
}

// ---------------------------------------------------------- 2. timeline

export function timeline(c) {
  if (!hasContent(c)) return `<div class="media timeline">${emptyNotice(c, "a timeline")}</div>`;
  const secs = sectionsOf(c).filter((s) => s.heading);
  const years = yearsIn(c);
  const events = secs.map((s, i) => {
    const year = years[i] ?? years[years.length - 1] ?? null;
    const label = c.date && i === 0 ? String(c.date).slice(0, 10)
      : year ? year
      : `T+${i}`;
    const detail = s.paras.join(" ");
    return `
    <li class="tl-event${i === 0 ? " is-first" : ""}" style="--i:${i}">
      <div class="tl-marker"><span class="tl-dot" aria-hidden="true"></span><span class="tl-when">${esc(label)}</span></div>
      <div class="tl-card">
        <h4 class="tl-title">${esc(s.heading)}</h4>
        ${s.paras[0] ? `<p class="tl-snippet">${esc(s.paras[0].slice(0, 220))}${detail.length > 220 ? "…" : ""}</p>` : ""}
        ${detail.length > 220 ? `
        <button class="tl-toggle" type="button" aria-expanded="false" aria-controls="tl-detail-${i}" data-tl-toggle>Read more<span class="visually-hidden"> about ${esc(s.heading)}</span></button>
        <div class="tl-detail" id="tl-detail-${i}" hidden>${esc(detail)}</div>` : ""}
      </div>
    </li>`;
  });
  return `
  <div class="media timeline" aria-label="Chronological timeline rendering">
    <header class="tl-head"><h3>${esc(c.title)} — chronology</h3>${c.byline ? `<p class="tl-by">${esc(c.byline)}${c.date ? ` · ${esc(c.date)}` : ""}</p>` : ""}</header>
    <ol class="tl-track">${events.join("")}
      <li class="tl-event tl-now" style="--i:${events.length}"><div class="tl-marker"><span class="tl-dot" aria-hidden="true"></span><span class="tl-when">now</span></div><div class="tl-card"><p>You are here — reading finished.</p></div></li>
    </ol>
  </div>`;
}

// ------------------------------------------------------ 3. presentation

export function presentation(c) {
  if (!hasContent(c)) return `<div class="media deck">${emptyNotice(c, "a presentation")}</div>`;
  const secs = sectionsOf(c).filter((s) => s.heading);
  const slides = [
    { kind: "title", title: c.title, sub: c.subtitle || c.byline || "", note: c.paragraphs[0]?.slice(0, 240) ?? "" },
    ...secs.map((s) => ({
      kind: "section", title: s.heading,
      bullets: sentences(s.paras.join(" ")).slice(0, 4),
      note: s.paras.join(" ").slice(0, 400),
    })),
  ];
  const n = slides.length;
  return `
  <div class="media deck" role="group" aria-roledescription="presentation deck" aria-label="${esc(c.title)} — slides" tabindex="0" data-deck>
    <div class="deck-stage" aria-live="polite">
      ${slides.map((s, i) => `
        <section class="deck-slide${i === 0 ? " is-active" : ""}" data-slide="${i}" ${i === 0 ? "" : `aria-hidden="true"`}>
          ${s.kind === "title"
            ? `<h3 class="slide-title">${esc(s.title ?? "")}</h3>${s.sub ? `<p class="slide-sub">${esc(s.sub)}</p>` : ""}<p class="slide-kicker">Re-rendered as a deck · ${n} slides</p>`
            : `<h4 class="slide-heading">${esc(s.title)}</h4><ul class="slide-bullets">${s.bullets.map((b) => `<li>${esc(b.slice(0, 160))}</li>`).join("")}</ul>`}
          <div class="slide-notes" data-slide-notes hidden>${esc(s.note ?? "")}</div>
        </section>`).join("")}
    </div>
    <div class="deck-bar">
      <button class="btn deck-btn" type="button" data-deck-prev disabled>‹ Prev</button>
      <span class="slide-counter" data-deck-counter aria-live="polite">Slide 1 / ${n}</span>
      <button class="btn deck-btn" type="button" data-deck-next ${n <= 1 ? "disabled" : ""}>Next ›</button>
      <button class="btn deck-btn ghost" type="button" aria-pressed="false" data-deck-notes>Notes</button>
      <div class="deck-progress" role="progressbar" aria-label="Deck progress" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="1"><div class="deck-progress-fill" data-deck-progress></div></div>
    </div>
    <p class="kbd-hint">Use ← → keys on the deck to navigate.</p>
  </div>`;
}

// ------------------------------------------------------------- 4. manga

const SFX = ["DOOM", "FWIP", "KRAK", "WHOOSH", "BLIP", "THWACK", "ZAP", "PING"];

export function manga(c) {
  if (!hasContent(c)) return `<div class="media manga">${emptyNotice(c, "manga panels")}</div>`;
  const imgs = safeImages(c);
  const secs = sectionsOf(c).filter((s) => s.heading || s.paras.length);
  const panels = secs.slice(0, 8).map((s, i) => {
    const lines = sentences(s.paras.join(" ") || s.heading).slice(0, 2);
    const art = imgs[i]
      ? `<img src="${escAttr(imgs[i])}" alt="Panel ${i + 1} art from the source page">`
      : `<div class="halftone" aria-hidden="true"><span class="sfx">${esc(SFX[i % SFX.length])}${i % 2 ? "!!" : "?"}</span></div>`;
    const size = ["", "w2", "", "h2", "w2", "", "", "h2"][i % 8];
    return `
      <figure class="panel ${size}">
        <div class="panel-art">${art}</div>
        <figcaption>
          ${s.heading ? `<span class="panel-title">${esc(s.heading)}</span>` : ""}
          ${lines.map((l, j) => `<span class="bubble ${j % 2 ? "right" : "left"}">${esc(l.slice(0, 180))}</span>`).join("")}
        </figcaption>
      </figure>`;
  });
  return `
  <div class="media manga" aria-label="Manga panel rendering">
    <header class="manga-head">
      <h3 class="manga-title"><span class="manga-sfx" aria-hidden="true">ドン!</span> ${esc(c.title)}</h3>
      <button class="btn ghost" type="button" aria-pressed="false" data-manga-dir>Read: left-to-right</button>
    </header>
    <div class="manga-grid" data-manga-grid>
      <figure class="panel title-panel">
        <div class="panel-art cover" aria-hidden="true"><span class="cover-title">${esc((c.title ?? "").slice(0, 60))}</span><span class="cover-by">${esc(c.byline || "")}</span></div>
        <figcaption><span class="bubble right">${esc((c.paragraphs[0] ?? c.subtitle ?? "A story in panels.").slice(0, 160))}</span></figcaption>
      </figure>
      ${panels.join("")}
    </div>
    <p class="seam">Panels and speech bubbles are generated from the page structure; swap in model-generated art via the documented seam.</p>
  </div>`;
}

// -------------------------------------------------------- 5. short video

export function shortVideo(c) {
  if (!hasContent(c)) return `<div class="media video">${emptyNotice(c, "a short-video storyboard")}</div>`;
  const secs = sectionsOf(c).filter((s) => s.heading || s.paras.length).slice(0, 7);
  let t = 0;
  const shots = secs.map((s, i) => {
    const text = s.paras.join(" ") || s.heading;
    const sent = sentences(text);
    const dur = Math.min(8, Math.max(2, Math.round(words(text) / 2.5)));
    const start = t; t += dur;
    const mm = String(Math.floor(start / 60)).padStart(1, "0"), ss = String(start % 60).padStart(2, "0");
    return {
      i, start, dur, tc: `${mm}:${ss}`,
      ost: (s.heading || sent[0] || c.title).slice(0, 48),
      vo: (sent.slice(1).join(" ") || sent[0] || text).slice(0, 200),
      visual: i === 0 ? "TITLE CARD — big text on gradient" : (imgsOf(c)[0] ? "B-ROLL — source page imagery, slow pan" : "SCREEN RECORDING — scroll the section, highlight key line"),
    };
  });
  const total = t;
  const tmm = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  return `
  <div class="media video" aria-label="Short-video storyboard rendering">
    <header class="video-head">
      <h3>${esc(c.title)} — storyboard</h3>
      <span class="video-total">≈ ${tmm} · ${shots.length} shots</span>
    </header>
    <div class="video-preview" aria-hidden="true"><div class="kenburns"></div><span class="video-ost" data-video-ost>${esc(shots[0].ost)}</span><span class="video-rec">● REC</span></div>
    <div class="video-controls">
      <button class="btn" type="button" data-video-play aria-label="Play storyboard preview">▶ Play</button>
      <button class="btn ghost" type="button" data-video-stop>■ Reset</button>
      <div class="video-progress" role="progressbar" aria-label="Storyboard playback" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="0"><div class="video-progress-fill" data-video-progress></div></div>
      <span class="video-tc mono" data-video-tc aria-live="off">0:00</span>
    </div>
    <ol class="video-script">
      ${shots.map((s) => `
        <li class="shot" data-start="${s.start}" data-dur="${s.dur}">
          <span class="t mono">${s.tc}</span>
          <div class="shot-body">
            <span class="shot-visual">${esc(s.visual)}</span>
            <span class="shot-ost">“${esc(s.ost)}”</span>
            <span class="shot-vo"><strong>VO:</strong> ${esc(s.vo)}</span>
          </div>
          <span class="shot-dur">${s.dur}s</span>
        </li>`).join("")}
    </ol>
    <p class="seam">Shot durations are estimated from word counts (~2.5 wps). A model would generate real b-roll + a voiced MP4 here.</p>
  </div>`;
}

// ------------------------------------------------------------ 6. tycoon

export function tycoon(c) {
  if (!hasContent(c)) return `<div class="media game">${emptyNotice(c, "a tycoon game")}</div>`;
  const secs = sectionsOf(c).filter((s) => s.heading).slice(0, 9);
  const lots = secs.map((s, i) => {
    const w = words(s.paras.join(" "));
    const cost = 40 + w * 2;
    const appeal = Math.min(5, 1 + Math.round(w / 40));
    return `
      <div class="lot" data-lot="${i}" data-cost="${cost}" data-appeal="${appeal}">
        <div class="lot-head"><span class="lot-icon" aria-hidden="true">${["🎢", "🎡", "🍕", "🎠", "🎪", "🎮", "🍿", "🚂", "🗼"][i % 9]}</span><span class="lot-name">${esc(s.heading)}</span></div>
        <p class="lot-desc" title="${escAttr(s.paras[0]?.slice(0, 120) ?? "")}">${esc((s.paras[0] ?? "").slice(0, 90))}${(s.paras[0] ?? "").length > 90 ? "…" : ""}</p>
        <div class="lot-meta"><span class="cost">$${cost}</span><span class="appeal" aria-label="appeal ${appeal} of 5">${"★".repeat(appeal)}${"☆".repeat(5 - appeal)}</span></div>
        <button class="btn build-btn" type="button" data-build aria-label="Build ${esc(s.heading)}">Build</button>
        <span class="lot-level" aria-hidden="true"></span>
      </div>`;
  });
  return `
  <div class="media game" aria-label="Tycoon game rendering">
    <header class="hud">
      <span class="hud-item">💵 Funds: <b data-hud-funds>500</b></span>
      <span class="hud-item">👀 Visitors: <b data-hud-visitors>0</b>/day</span>
      <span class="hud-item">⭐ XP: <b data-hud-xp>0</b> · Lv <b data-hud-level>1</b></span>
      <button class="btn ghost" type="button" data-game-reset>Restart</button>
    </header>
    <div class="game-goal" role="status">🎯 Objective: build every attraction in “${esc(c.title)}”.</div>
    <div class="game-grid" data-game-grid>${lots.join("")}</div>
    <div class="game-win" data-game-win hidden>🏆 Park complete! Every section built. <button class="btn" type="button" data-game-reset>Play again</button></div>
    <p class="seam">Each section of the page becomes an attraction; costs and appeal derive from section length. Income ticks every second while the panel is open.</p>
  </div>`;
}

// ------------------------------------------------------ 7. audio summary

export function audioSummary(c) {
  const scriptSentences = [
    c.title, c.subtitle ?? "", ...(c.paragraphs ?? []).slice(0, 6),
  ].filter(Boolean);
  const sents = scriptSentences.flatMap(sentences).slice(0, 24);
  if (!sents.length) return `<div class="media audio">${emptyNotice(c, "an audio summary")}</div>`;
  let char = 0;
  const spans = sents.map((s, i) => {
    const meta = `data-i="${i}" data-char="${char}"`;
    char += s.length + 1;
    return `<span class="sentence" ${meta}>${esc(s)} </span>`;
  });
  const script = sents.join(" ").slice(0, 2200);
  const estMin = Math.max(1, Math.round(words(script) / 150));
  const voicesSupported = typeof speechSynthesis !== "undefined" ? "" : "disabled";
  return `
  <div class="media audio" aria-label="Audio summary rendering">
    <header class="audio-head">
      <h3>${esc(c.title)} — audio summary</h3>
      <span class="audio-est">≈ ${estMin} min listen · ${sents.length} sentences</span>
    </header>
    <div class="audio-controls">
      <button class="btn" type="button" data-audio-play ${voicesSupported}>▶<span class="visually-hidden"> Play audio summary</span></button>
      <button class="btn ghost" type="button" data-audio-stop>■<span class="visually-hidden"> Stop audio</span></button>
      <label class="audio-rate">Rate <input type="range" min="0.5" max="2" step="0.25" value="1" data-audio-rate> <output data-audio-rate-out>1×</output></label>
      <label class="audio-voice">Voice <select data-audio-voice><option value="">System default</option></select></label>
    </div>
    <p class="audio-status" role="status" aria-live="polite" data-audio-status>Ready to narrate ${sents.length} sentences.</p>
    <div class="audio-transcript" data-transcript tabindex="0" aria-label="Transcript, highlights follow playback">${spans.join("")}</div>
    <p class="seam">Narration uses the browser SpeechSynthesis API; a model voice (TTS) can replace it via the documented seam.</p>
    <template data-audio-script>${esc(script)}</template>
  </div>`;
}

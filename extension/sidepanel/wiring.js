// wiring.js — chrome-free renderer interaction wiring.
//
// Shared by the extension side panel (app.js) and the static GitHub Pages
// demo (docs/demo.js). Owns: renderer dispatch, per-URL state persistence
// (localStorage), and all interactive engines (deck, timeline disclosures,
// manga direction, storyboard playhead, tycoon economy, speech synthesis).
// Any chrome.* API use lives in app.js, never here.

import {
  academicPaper, timeline, presentation, manga, shortVideo, tycoon, audioSummary,
} from "../renderers/renderers.js";

const RENDERERS = {
  academic: academicPaper, timeline, presentation, manga, shortVideo, tycoon, audio: audioSummary,
};

// ------------------------------------------------------------- state mgmt

export function stateKey(content) {
  let u;
  try { u = new URL(content?.url ?? "about:blank"); } catch { u = new URL("about:blank"); }
  return `how-i-learn:state:${content?.origin ?? ""}${u.pathname}`;
}

export function loadState(content) {
  try { return JSON.parse(localStorage.getItem(stateKey(content)) ?? "{}"); }
  catch { return {}; }
}
export function saveState(content, patch) {
  if (!content?.url) return;
  try {
    localStorage.setItem(stateKey(content), JSON.stringify({ ...loadState(content), ...patch }));
  } catch { /* storage full/blocked — non-fatal */ }
}

// ----------------------------------------------------------- surface factory

/**
 * createSurface(outputEl, io) → { render(content, mediaType) }
 * io.navigate(url, label) is invoked for in-renderer navigation links
 * (references, empty-state links) when provided.
 */
export function createSurface(outputEl, io = {}) {
  let activeWire = null;

  function render(content, mediaType, { restore = true } = {}) {
    if (activeWire) { try { activeWire(); } catch { /* noop */ } activeWire = null; }
    const state = restore ? loadState(content) : {};
    const fn = RENDERERS[mediaType] ?? academicPaper;
    outputEl.innerHTML = fn(content);

    const wires = {
      academic: wireSharedLinks, timeline: wireTimeline, presentation: () => wireDeck(content, state),
      manga: () => wireManga(content, state), shortVideo: wireVideo, tycoon: () => wireTycoon(content, state),
      audio: () => wireAudio(content, state),
    };
    (wires[mediaType] ?? wireSharedLinks)(content, state);
  }

  function wireSharedLinks() {
    outputEl.querySelectorAll("[data-nav]").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        io.navigate?.(a.getAttribute("href"), a.textContent.trim());
      });
    });
  }

  // ------------------------------------------------------------ 3. deck

  function wireDeck(content, state) {
    const root = outputEl.querySelector("[data-deck]");
    if (!root) return;
    const slides = [...root.querySelectorAll(".deck-slide")];
    if (!slides.length) return;
    let i = Math.min(Math.max(state.deck?.i ?? 0, 0), slides.length - 1);

    const prev = root.querySelector("[data-deck-prev]");
    const next = root.querySelector("[data-deck-next]");
    const counter = root.querySelector("[data-deck-counter]");
    const fill = root.querySelector("[data-deck-progress]");
    const progress = root.querySelector(".deck-progress");
    const notesBtn = root.querySelector("[data-deck-notes]");

    function update() {
      slides.forEach((s, k) => {
        s.classList.toggle("is-active", k === i);
        if (k === i) s.removeAttribute("aria-hidden"); else s.setAttribute("aria-hidden", "true");
      });
      counter.textContent = `Slide ${i + 1} / ${slides.length}`;
      fill.style.width = `${((i + 1) / slides.length) * 100}%`;
      progress.setAttribute("aria-valuenow", String(i + 1));
      prev.toggleAttribute("disabled", i === 0);
      next.toggleAttribute("disabled", i === slides.length - 1);
      saveState(content, { deck: { i } });
    }
    prev.addEventListener("click", () => { if (i > 0) { i--; update(); } });
    next.addEventListener("click", () => { if (i < slides.length - 1) { i++; update(); } });
    root.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" && i < slides.length - 1) { i++; update(); e.preventDefault(); }
      if (e.key === "ArrowLeft" && i > 0) { i--; update(); e.preventDefault(); }
    });
    notesBtn?.addEventListener("click", () => {
      const on = notesBtn.getAttribute("aria-pressed") === "true";
      notesBtn.setAttribute("aria-pressed", String(!on));
      root.querySelectorAll("[data-slide-notes]").forEach((n) => { n.hidden = on; });
    });
    update();
  }

  // --------------------------------------------------------- 2. timeline

  function wireTimeline() {
    outputEl.querySelectorAll("[data-tl-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const detail = outputEl.querySelector(`#${btn.getAttribute("aria-controls")}`);
        const open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", String(!open));
        btn.firstChild.textContent = open ? "Read more" : "Show less";
        if (detail) detail.hidden = open;
      });
    });
    wireSharedLinks();
  }

  // ------------------------------------------------------------ 4. manga

  function wireManga(content, state) {
    const grid = outputEl.querySelector("[data-manga-grid]");
    const btn = outputEl.querySelector("[data-manga-dir]");
    if (!grid || !btn) return;
    let rtl = Boolean(state.manga?.rtl);
    function apply() {
      grid.setAttribute("dir", rtl ? "rtl" : "ltr");
      btn.setAttribute("aria-pressed", String(rtl));
      btn.textContent = rtl ? "Read: right-to-left" : "Read: left-to-right";
    }
    btn.addEventListener("click", () => {
      rtl = !rtl;
      apply();
      saveState(content, { manga: { ...(loadState(content).manga ?? {}), rtl } });
    });
    apply();
  }

  // ---------------------------------------------------------- 5. video

  function wireVideo() {
    const playBtn = outputEl.querySelector("[data-video-play]");
    const stopBtn = outputEl.querySelector("[data-video-stop]");
    const fill = outputEl.querySelector("[data-video-progress]");
    const tc = outputEl.querySelector("[data-video-tc]");
    const ost = outputEl.querySelector("[data-video-ost]");
    const progress = outputEl.querySelector(".video-progress");
    const shots = [...outputEl.querySelectorAll(".shot")];
    if (!playBtn || !shots.length) return;
    const items = shots.map((s) => ({ el: s, start: Number(s.dataset.start), dur: Number(s.dataset.dur) }));
    const total = items.at(-1).start + items.at(-1).dur;
    let t = 0, timer = null;

    const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
    function paint() {
      const cur = items.find((s) => t >= s.start && t < s.start + s.dur) ?? (t >= total ? items.at(-1) : items[0]);
      items.forEach((s) => s.el.classList.toggle("now", s === cur));
      if (cur && ost) ost.textContent = cur.el.querySelector(".shot-ost")?.textContent.replace(/^[“"]|["”]$/g, "") ?? "";
      if (fill) fill.style.width = `${Math.min(100, (t / total) * 100)}%`;
      if (progress) progress.setAttribute("aria-valuenow", String(Math.round(t)));
      if (tc) tc.textContent = fmt(t);
    }
    function stop(reset = true) {
      if (timer) { clearInterval(timer); timer = null; }
      playBtn.textContent = "▶ Play";
      if (reset) { t = 0; paint(); }
    }
    playBtn.addEventListener("click", () => {
      if (timer) { stop(false); return; }
      if (t >= total) t = 0;
      playBtn.textContent = "⏸ Pause";
      timer = setInterval(() => {
        t = Math.min(total, t + 0.2);
        paint();
        if (t >= total) stop(false);
      }, 200);
    });
    stopBtn.addEventListener("click", () => stop(true));
    activeWire = () => stop(true);
    paint();
  }

  // ---------------------------------------------------------- 6. tycoon

  function wireTycoon(content, state) {
    const grid = outputEl.querySelector("[data-game-grid]");
    const fundsEl = outputEl.querySelector("[data-hud-funds]");
    const visitorsEl = outputEl.querySelector("[data-hud-visitors]");
    const xpEl = outputEl.querySelector("[data-hud-xp]");
    const levelEl = outputEl.querySelector("[data-hud-level]");
    const winEl = outputEl.querySelector("[data-game-win]");
    if (!grid) return;
    const lots = [...grid.querySelectorAll(".lot")];
    const g = { funds: 500, xp: 0, built: {}, ...(state.tycoon ?? {}) };
    let timer = null;

    const appealOf = (lot) => Number(lot.dataset.appeal) || 1;
    const costOf = (lot) => Number(lot.dataset.cost) || 50;

    function paint() {
      fundsEl.textContent = String(Math.round(g.funds));
      const visitors = lots.reduce((n, l, i) => n + (g.built[i] ? appealOf(l) * (3 + 2 * (g.built[i] - 1)) : 0), 0);
      visitorsEl.textContent = String(visitors);
      xpEl.textContent = String(g.xp);
      levelEl.textContent = String(1 + Math.floor(g.xp / 50));
      lots.forEach((lot, i) => {
        const lvl = g.built[i] ?? 0;
        lot.classList.toggle("built", lvl > 0);
        lot.querySelector(".lot-level")?.setAttribute("data-level", String(lvl || 1));
        const btn = lot.querySelector("[data-build]");
        if (lvl >= 3) { btn.textContent = "Maxed out"; btn.disabled = true; }
        else {
          const price = lvl === 0 ? costOf(lot) : Math.round(costOf(lot) * 0.6);
          btn.textContent = lvl === 0 ? `Build · $${price}` : `Upgrade · $${price}`;
          btn.toggleAttribute("disabled", g.funds < price);
        }
      });
      const done = lots.length > 0 && lots.every((_, i) => g.built[i]);
      if (winEl) winEl.hidden = !done;
      saveState(content, { tycoon: g });
    }
    lots.forEach((lot, i) => {
      lot.querySelector("[data-build]")?.addEventListener("click", () => {
        const lvl = g.built[i] ?? 0;
        if (lvl >= 3) return;
        const price = lvl === 0 ? costOf(lot) : Math.round(costOf(lot) * 0.6);
        if (g.funds < price) return;
        g.funds -= price;
        g.built[i] = lvl + 1;
        g.xp += 10;
        paint();
      });
    });
    outputEl.querySelectorAll("[data-game-reset]").forEach((btn) =>
      btn.addEventListener("click", () => { g.funds = 500; g.xp = 0; g.built = {}; paint(); }));
    timer = setInterval(() => {
      const income = lots.reduce((n, l, i) => n + (g.built[i] ? appealOf(l) * g.built[i] : 0), 0);
      if (income) { g.funds += income; g.xp += 1; paint(); }
    }, 1000);
    activeWire = () => { if (timer) clearInterval(timer); };
    paint();
  }

  // ---------------------------------------------------------- 7. audio

  function wireAudio(content, state) {
    const playBtn = outputEl.querySelector("[data-audio-play]");
    const stopBtn = outputEl.querySelector("[data-audio-stop]");
    const rateInput = outputEl.querySelector("[data-audio-rate]");
    const rateOut = outputEl.querySelector("[data-audio-rate-out]");
    const voiceSel = outputEl.querySelector("[data-audio-voice]");
    const statusEl = outputEl.querySelector("[data-audio-status]");
    const spans = [...outputEl.querySelectorAll(".sentence")];
    if (!playBtn || !spans.length) return;
    const synth = typeof speechSynthesis !== "undefined" ? speechSynthesis : null;

    let queue = [], idx = 0, speaking = false, playToken = 0;
    const rate = () => Number(rateInput?.value ?? 1);

    if (rateInput && state.audio?.rate) { rateInput.value = String(state.audio.rate); }
    if (rateOut) rateOut.textContent = `${rate()}×`;
    rateInput?.addEventListener("input", () => {
      rateOut.textContent = `${rate()}×`;
      saveState(content, { audio: { ...(loadState(content).audio ?? {}), rate: rate() } });
    });
    voiceSel?.addEventListener("change", () => {
      saveState(content, { audio: { ...(loadState(content).audio ?? {}), voice: voiceSel.value } });
    });

    function voices() {
      try { return synth ? synth.getVoices() : []; } catch { return []; }
    }
    function fillVoices() {
      if (!voiceSel) return;
      const vs = voices().filter((v) => /^en/i.test(v.lang));
      const cur = state.audio?.voice ?? voiceSel.value;
      voiceSel.innerHTML = `<option value="">System default</option>` +
        vs.map((v) => `<option value="${v.voiceURI}">${v.name}</option>`).join("");
      if ([...voiceSel.options].some((o) => o.value === cur)) voiceSel.value = cur;
    }
    if (synth) { fillVoices(); synth.addEventListener?.("voiceschanged", fillVoices); }

    function highlight() {
      spans.forEach((s, k) => {
        s.classList.toggle("is-speaking", k === idx);
        s.classList.toggle("is-done", k < idx);
      });
      spans[idx]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    const playLabel = (txt) => { playBtn.innerHTML = txt; };

    function speakNext(token) {
      if (token !== playToken) return; // a later play/stop superseded this run
      if (idx >= queue.length) { finishAll(token); return; }
      const u = new SpeechSynthesisUtterance(queue[idx]);
      u.rate = rate();
      const v = voices().find((x) => x.voiceURI === (voiceSel?.value || ""));
      if (v) u.voice = v;
      u.onend = () => { if (token !== playToken) return; idx++; highlight(); speakNext(token); };
      u.onerror = () => { if (token !== playToken) return; idx++; highlight(); speakNext(token); };
      statusEl.textContent = `Speaking sentence ${idx + 1} of ${queue.length}…`;
      highlight();
      try { synth.speak(u); } catch { statusEl.textContent = "Speech synthesis unavailable in this browser."; }
    }
    function finishAll(token) {
      if (token !== playToken) return;
      speaking = false;
      playLabel("▶<span class='visually-hidden'> Play audio summary</span>");
      statusEl.textContent = `Done — narrated ${queue.length} of ${queue.length} sentences.`;
      spans.forEach((s) => s.classList.remove("is-speaking", "is-done"));
    }
    function stoppedByUser(token) {
      if (token !== playToken) return;
      speaking = false;
      playLabel("▶<span class='visually-hidden'> Play audio summary</span>");
      const at = Math.min(idx + 1, queue.length);
      statusEl.textContent = queue.length
        ? `Stopped at sentence ${at} of ${queue.length}.`
        : "Stopped.";
      spans.forEach((s) => s.classList.remove("is-speaking"));
    }

    playBtn.addEventListener("click", () => {
      if (!synth) { statusEl.textContent = "Speech synthesis is not available here."; return; }
      if (speaking) { synth.pause?.(); speaking = false; playLabel("▶<span class='visually-hidden'> Resume</span>"); statusEl.textContent = "Paused."; return; }
      if (synth.paused && synth.speaking) { synth.resume?.(); speaking = true; playLabel("⏸<span class='visually-hidden'> Pause audio summary</span>"); statusEl.textContent = "Resumed."; return; }
      synth.cancel?.();
      queue = spans.map((s) => s.textContent.trim()).filter(Boolean);
      idx = 0; speaking = true;
      const token = ++playToken;
      playLabel("⏸<span class='visually-hidden'> Pause audio summary</span>");
      speakNext(token);
    });
    stopBtn.addEventListener("click", () => {
      synth?.cancel?.();
      stoppedByUser(++playToken);
    });
    activeWire = () => { try { synth?.cancel?.(); } catch { /* noop */ } };
  }

  return { render };
}

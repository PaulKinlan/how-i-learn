// Content script: extract the page's readable structure for the renderers.
// Runs on arbitrary pages; must never throw into the page. Produces a
// normalized content model: {url, origin, title, subtitle, headings,
// paragraphs, images, links, byline, date}.
//
// Test seam: adding ?__hil_fault__=extract to the URL makes the responder
// reply with {error} instead of content, so the panel's error/retry path
// can be exercised end-to-end.

(() => {
  "use strict";

  function extract() {
    const text = (el) => (el ? String(el.textContent ?? "").replace(/\s+/g, " ").trim() : "");

    const h1 = text(document.querySelector("h1"));
    const title = h1 || String(document.title ?? "").trim();
    const subtitle = text(document.querySelector("article h2, main h2, h2")) || "";

    const seen = new Set();
    const headings = [...document.querySelectorAll("article h1, article h2, article h3, main h1, main h2, main h3, h1, h2, h3")]
      .map((h) => ({ level: Number(h.tagName[1]) || 2, text: text(h) }))
      .filter((h) => {
        if (!h.text || h.text.length > 300 || seen.has(h.text)) return false;
        seen.add(h.text);
        return true;
      })
      .slice(0, 24);

    const pSeen = new Set();
    const paragraphs = [...document.querySelectorAll("article p, main p, p")]
      .map((p) => {
        // Ignore paragraphs that are just link lists / nav chrome.
        const linkText = [...p.querySelectorAll("a")].map((a) => text(a)).join(" ");
        const t = text(p);
        if (linkText && linkText.length > t.length * 0.7) return "";
        return t;
      })
      .filter((t) => {
        if (t.length < 25 || t.length > 4000 || pSeen.has(t)) return false;
        pSeen.add(t);
        return true;
      })
      .slice(0, 40);

    const images = [...document.querySelectorAll("article img, main img, img")]
      .map((img) => img.currentSrc || img.src || "")
      .filter((s) => /^https?:\/\//.test(s) && !/(sprite|icon|avatar|logo|1x1|pixel)/i.test(s))
      .filter((s, i, arr) => arr.indexOf(s) === i)
      .slice(0, 8);

    const links = [...document.querySelectorAll("article a[href], main a[href], a[href]")]
      .map((a) => ({
        text: text(a).slice(0, 80),
        href: a.href,
        sameOrigin: a.origin === location.origin,
      }))
      .filter((l) => /^https?:/.test(l.href) && l.text)
      .filter((l, i, arr) => arr.findIndex((x) => x.href === l.href) === i)
      .slice(0, 30);

    const authorEl = document.querySelector("meta[name='author']");
    const byline =
      (authorEl ? String(authorEl.content ?? "").trim() : "") ||
      text(document.querySelector("[rel='author']")) ||
      "";

    const timeEl = document.querySelector("time[datetime], time");
    const date =
      (timeEl ? String(timeEl.getAttribute("datetime") ?? timeEl.textContent ?? "").trim().slice(0, 10) : "") ||
      String(document.querySelector("meta[property='article:published_time']")?.content ?? "").slice(0, 10) ||
      "";

    return {
      url: location.href,
      origin: location.origin,
      title,
      subtitle: subtitle === title ? "" : subtitle,
      headings,
      paragraphs,
      images,
      links,
      byline,
      date,
    };
  }

  // Exposed for tooling (e.g. scripts/build-demo.mjs injects this file into
  // a plain tab and calls window.__hilExtract()). Harmless in production.
  if (typeof window !== "undefined") window.__hilExtract = extract;

  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === "how-i-learn:extract") {
        if (/[?&]__hil_fault__=extract\b/.test(location.search)) {
          sendResponse({ error: "Fault injected: extraction disabled (__hil_fault__=extract)" });
          return true;
        }
        try {
          sendResponse(extract());
        } catch (e) {
          sendResponse({ error: String(e?.message ?? e), url: location.href, origin: location.origin,
            title: "", subtitle: "", headings: [], paragraphs: [], images: [], links: [], byline: "", date: "" });
        }
        return true;
      }
    });
  }
})();

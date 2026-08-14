// Content script: extract the page's readable structure for the renderers.
// Runs in the page; sends a normalized content model to the side panel.

(() => {
  "use strict";

  function extract() {
    const text = (el) => (el ? el.textContent.trim() : "");

    const title = text(document.querySelector("h1")) ||
      document.title || "";
    const subtitle = text(document.querySelector("h2")) || "";

    const headings = [...document.querySelectorAll("h1, h2, h3")]
      .map((h) => ({ level: Number(h.tagName[1]), text: text(h) }))
      .filter((h) => h.text);

    const paragraphs = [...document.querySelectorAll("article p, main p, p")]
      .map((p) => text(p))
      .filter((t) => t.length > 40)
      .slice(0, 40);

    const images = [...document.querySelectorAll("article img, main img, img")]
      .map((img) => img.src)
      .filter((s) => s && s.startsWith("http"))
      .slice(0, 8);

    const links = [...document.querySelectorAll("article a, main a, a[href]")]
      .map((a) => ({
        text: text(a).slice(0, 80),
        href: a.href,
        sameOrigin: a.origin === location.origin,
      }))
      .filter((l) => l.href && l.href.startsWith("http") && l.text)
      .slice(0, 30);

    return {
      url: location.href,
      origin: location.origin,
      title,
      subtitle,
      headings,
      paragraphs,
      images,
      links,
      byline: text(document.querySelector("meta[name='author']")) ||
        text(document.querySelector("[rel='author']")) || "",
      date: text(document.querySelector("time")) ||
        (document.querySelector("meta[name='article:published_time']")?.content || ""),
    };
  }

  // Respond to the side panel asking for content.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "how-i-learn:extract") {
      sendResponse(extract());
      return true;
    }
  });
})();

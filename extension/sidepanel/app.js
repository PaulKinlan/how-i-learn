// How I Learn — side panel controller (chrome.* concerns only).
// Rendering + interaction wiring lives in wiring.js (chrome-free, shared
// with the Pages demo). This file owns: tab discovery, content extraction
// with error routing, picker/popout UI, navigation, and failure states.

import { createSurface } from "./wiring.js";
import { validateContent } from "../lib/validate.js";

const picker = document.getElementById("media-picker");
const output = document.getElementById("output");
const navLinks = document.getElementById("nav-links");
const popout = document.getElementById("popout");

let current = null;      // last extracted content model
let currentTabId = null; // tab we extracted from

const surface = createSurface(output, {
  navigate: (url) => navigateTo(url),
});

function renderCurrent() {
  if (current) surface.render(current, mediaType());
}
function mediaType() { return picker.value || "academic"; }

// ------------------------------------------------------- content loading

async function findTargetTab() {
  const http = ["http://*/*", "https://*/*"];
  // 1) active http(s) tab in this window (normal side-panel case)
  let tabs = await chrome.tabs.query({ active: true, currentWindow: true, url: http });
  // 2) any http(s) tab in this window (extension page opened as a tab / popout)
  if (!tabs.length) tabs = await chrome.tabs.query({ currentWindow: true, url: http });
  // 3) any http(s) tab anywhere (popout in its own window)
  if (!tabs.length) tabs = await chrome.tabs.query({ url: http });
  return tabs[0] ?? null;
}

async function extractFromTab(tabId) {
  let content = null;
  try {
    content = await chrome.tabs.sendMessage(tabId, { type: "how-i-learn:extract" });
  } catch { /* content script not injected yet */ }
  if (content == null) {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content-script/extract.js"] });
    content = await chrome.tabs.sendMessage(tabId, { type: "how-i-learn:extract" });
  }
  // Route error/empty/malformed payloads to the visible error state —
  // never render an error object as if it were content.
  return validateContent(content);
}

function showError(message) {
  current = null;
  output.innerHTML = `
    <div class="error-panel" role="alert">
      <strong>Couldn’t re-render this page.</strong>
      <p>${String(message).replace(/</g, "&lt;")}</p>
      <button class="btn" id="retry-extract" type="button">Retry</button>
    </div>`;
  document.getElementById("retry-extract").addEventListener("click", () => refresh());
}

let navDebounce = null;
chrome.tabs.onUpdated?.addListener?.((tabId, info) => {
  if (tabId === currentTabId && info.status === "complete") {
    clearTimeout(navDebounce);
    navDebounce = setTimeout(() => refresh(), 400);
  }
});

async function refresh() {
  const tab = await findTargetTab();
  if (!tab || !/^https?:/.test(tab.url || "")) {
    current = null;
    output.innerHTML = `<p class="hint">Open a web page, then come back here.</p>`;
    return;
  }
  currentTabId = tab.id;
  try {
    const content = await extractFromTab(tab.id);
    current = content;
    renderCurrent();
    renderNav(content);
  } catch (e) {
    showError(String(e?.message ?? e));
  }
}

function renderNav(content) {
  navLinks.innerHTML = "";
  const links = (content?.links ?? []).filter((l) => l.sameOrigin !== false && /^https?:/.test(l.href)).slice(0, 12);
  for (const l of links) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.textContent = l.text;
    a.href = "#";
    a.title = l.href;
    a.addEventListener("click", async (e) => {
      e.preventDefault();
      await navigateTo(l.href);
    });
    li.appendChild(a);
    navLinks.appendChild(li);
  }
}

async function navigateTo(url) {
  const tab = await findTargetTab();
  if (!tab) return;
  currentTabId = tab.id;
  try {
    await chrome.tabs.update(tab.id, { url });
    // Wait for the navigation to settle (tabs.onUpdated handles the common case;
    // this explicit wait covers same-document navigations too).
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const [t] = await chrome.tabs.get(tab.id);
        if (t.status === "complete") break;
      } catch { break; }
    }
    const content = await extractFromTab(tab.id);
    current = content;
    renderCurrent();
    renderNav(content);
  } catch (e) {
    showError(String(e?.message ?? e));
  }
}

// ------------------------------------------------------------- picker UI

picker.addEventListener("change", renderCurrent);

popout.addEventListener("click", () => {
  chrome.windows.create({
    url: chrome.runtime.getURL("sidepanel/index.html"),
    type: "popup",
    width: 900,
    height: 780,
  });
});

refresh();

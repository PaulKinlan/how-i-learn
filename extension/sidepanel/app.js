import {
  academicPaper, timeline, presentation, manga, shortVideo, tycoon, audioSummary,
} from "../renderers/renderers.js";

const picker = document.getElementById("media-picker");
const output = document.getElementById("output");
const navLinks = document.getElementById("nav-links");
const popout = document.getElementById("popout");

let current = null;
let mediaType = localStorage.getItem("how-i-learn:media") || "academic";
picker.value = mediaType;

function render(content) {
  const fns = { academic: academicPaper, timeline, presentation, manga, shortVideo, tycoon, audio: audioSummary };
  const fn = fns[mediaType] || academicPaper;
  output.innerHTML = fn(content);
  // Wire audio playback.
  output.querySelectorAll("[data-audio-play]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const u = new SpeechSynthesisUtterance(btn.dataset.audioPlay);
      u.rate = 1;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    });
  });
  output.querySelectorAll("[data-audio-stop]").forEach((btn) => {
    btn.addEventListener("click", () => speechSynthesis.cancel());
  });
}

async function loadContent(tab) {
  // Ask the content script to extract the current page.
  try {
    const content = await chrome.tabs.sendMessage(tab.id, { type: "how-i-learn:extract" });
    if (content) return content;
  } catch { /* content script not yet injected */ }

  // Fallback: inject + re-ask.
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content-script/extract.js"] });
  return chrome.tabs.sendMessage(tab.id, { type: "how-i-learn:extract" });
}

function renderNav(content) {
  navLinks.innerHTML = "";
  const links = (content?.links || []).slice(0, 12);
  for (const l of links) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.textContent = l.text;
    a.href = "#";
    a.title = l.href;
    a.addEventListener("click", async (e) => {
      e.preventDefault();
      await navigateTo(l.href, l.text);
    });
    li.appendChild(a);
    navLinks.appendChild(li);
  }
}

async function navigateTo(url, label) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.tabs.update(tab.id, { url });
  await new Promise((r) => setTimeout(r, 1200)); // let the page load
  const content = await loadContent(tab);
  current = content;
  render(content);
  renderNav(content);
}

async function refresh() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || "")) {
    output.innerHTML = `<p class="hint">Open a web page, then come back here.</p>`;
    return;
  }
  const content = await loadContent(tab);
  current = content;
  render(content);
  renderNav(content);
}

picker.addEventListener("change", () => {
  mediaType = picker.value;
  localStorage.setItem("how-i-learn:media", mediaType);
  if (current) render(current);
});

popout.addEventListener("click", async () => {
  // Pop-out: open the side panel as a full window.
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.windows.create({
    url: chrome.runtime.getURL("sidepanel/index.html"),
    type: "popup",
    width: 900,
    height: 720,
  });
});

refresh();

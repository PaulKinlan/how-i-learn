# How I Learn

A Chrome extension that re-renders any website in the media type you learn best,
inspired by the "how I learn" post (rollercoaster-tycoon-style demos for concepts).

## Media types

| Renderer | How it renders |
|---|---|
| Academic paper | title + byline + abstract + headings + body + references from the page links |
| Timeline | headings as a vertical timeline of events |
| Presentation | headings as slides (deck) |
| Manga panels | paragraphs as comic panels (real images when present; generative seam documented) |
| Short video | paragraphs as a shot list with timecodes (generative seam for b-roll + voiceover) |
| Tycoon game | headings as buildable tiles (generative seam for interactive mechanics) |
| Audio summary | speechSynthesis narration + a transcript |

## Load it

1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `extension/` folder.
2. Open any page (or the included `extension/fixture/` sample site via a local server).
3. Click the toolbar icon to open the side panel; pick a media type; the page re-renders.
4. **Next pages** lists the page links — clicking one navigates + re-renders that page in the chosen media type. **⤢** pops out to full screen.

## Architecture

- `content-script/extract.js` — extracts a normalized content model (title, headings, paragraphs, images, links) from the live page.
- `sidepanel/app.js` — fetches content, renders via the selected renderer, drives next-page navigation.
- `renderers/renderers.js` — one function per media type; each returns HTML from the content model. Generative-media seams are documented where a model would produce richer output (provider-agnostic).
- Same-origin next-page navigation is supported; cross-origin fetch is documented as a limitation (the fixture is same-origin).

## Test

```sh
cd extension && deno test tests/
```

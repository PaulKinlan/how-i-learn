# Fixture — curated content snapshot of aifoc.us (Paul's site)

**This is a curated, dated content snapshot — not a complete mirror.** It exists
so the extension (and the test harness) can run against a real Paul Kinlan
site with deterministic content and no network access.

## Provenance

- **Source:** https://aifoc.us/ (Hugo static build, Paul Kinlan's site)
- **Acquired:** 2026-08-14, via `curl -L` with a desktop Chrome UA string
- **Curated pages** (the homepage plus the essays it links to):
  | Snapshot path | Source URL |
  |---|---|
  | `index.html` | `https://aifoc.us/` |
  | `how-might-a-modern-lighthouse-work-with-llms/index.html` | `https://aifoc.us/how-might-a-modern-lighthouse-work-with-llms/` |
  | `influencing-model-output-with-urls/index.html` | `https://aifoc.us/influencing-model-output-with-urls/` |
  | `please-mind-the-model-gap/index.html` | `https://aifoc.us/please-mind-the-model-gap/` |
  | `authors/paulkinlan/index.html` | `https://aifoc.us/authors/paulkinlan/` |
- **Transforms applied (the only edits):** third-party scripts/styles removed
  (WebMCP bridge module, Google Tag Manager + dataLayer shim, Google Fonts
  links) and absolute `https://aifoc.us/…` URLs rewritten to root-relative so
  the snapshot resolves locally. Page HTML is otherwise as served.
- **Integrity:** see `SHA256SUMS` (checksums of every snapshot file).

## Known gaps (deliberate)

The snapshot omits first-party resources the curated pages reference but the
renderers do not need, e.g. the `/css/` bundle endpoint, `/images/` assets
beyond `paulkinlan.png`/`andreban.png`, other essay pages, favicon, RSS.
Links to missing pages still resolve to local 404s inside the fixture server.

## Required local assets

Only `images/paulkinlan.png` and `images/andreban.png` ship; both are needed
by the homepage/author page rendering.

## Serve

From `extension/fixture/`:

    python3 -m http.server 8791

then open http://127.0.0.1:8791/ — the snapshot is mounted so root-relative
links work exactly as on the live site.

## Fidelity note (verified 2026-08-14)

Checked against the live site by direct comparison — including the essay H1s,
which really are the lowercase "how might a modern lighthouse work with large
language models?" style titles on aifoc.us itself (they are not slug
humanizations introduced by this snapshot).

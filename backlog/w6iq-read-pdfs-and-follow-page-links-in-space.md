---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Read PDFs and follow page links in Space

## Summary

Read the original PDF inside Space from **Files**, a note or Chat. A link to a specific page lets the reader verify a citation without searching through the document.

## Decisions

- Use the same tabs and navigation as notes so the reader can go back to the previous document.
- Show the original layout, including scans. Support scrolling, zoom, page numbers and copying selectable text.
- Open a page link at the cited page. Open a whole document at the first page.
- Keep the reader local and read-only. Leave out PDF search, text recognition, annotation tools and editing.

## Outcome

Read a PDF in an existing tab from **Files**, a note or Chat. [Page links](../docs/product/notes.md#attachments-and-images) open at the citation. Scroll, change the zoom and copy selectable text. Back and Forward remember the position during the session. Reading leaves the file and its history unchanged.

The [local reader](../docs/product/workspace.md#read-files) accepts up to 32 MiB and 10,000 pages. It reports unavailable pages, password requests and oversized scans. No PDF search, OCR or new tab controls.

Independent review passed after fixes. The final project check passed all 351 offline tests and built the app. No authenticated model calls or new follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on [tq8g](tq8g-read-text-files-and-images-in-existing.md). Extend its read-only file path and [source links](tq8g-read-text-files-and-images-in-existing/product.md#follow-a-source-link) with a PDF reader. See the [approach comparison](d7mj-evaluate-ways-to-open-pdf-sources.md#outcome).

1. Load the installed PDF.js browser viewer and matching worker on first use. Bundle required fonts, character maps and decoders locally. Verify that the production build serves these assets under the [service policy](../server/http.ts) with no remote requests. Keep workspace files outside static assets. Use checked, bounded file reads at the requested revision. Disable PDF scripts, interactive forms, embedded file launches and external actions.
2. Render visible pages on demand with selectable text where available. Release work and memory when navigating away. Fit the page width initially. Provide zoom, scrolling, current and total page numbers and direct page entry inside the reader. Keep the reader position when switching tabs or going back and forward in the session. Reuse tab restoration without adding persistent reading history.
3. Open a PDF from **Files** and test both whole-file links and `Report.pdf#page=5` from a nested note and Chat. Resolve the file separately from its one-based page number. Keep the suffix through moves, undo and link repair. Report missing files and invalid or out-of-range pages. Never silently present a different page as the citation.
4. For [API parity](../docs/architecture/design.md#space-api-and-visible-results), add an optional one-based `page` to the window `open` command for PDF paths. Keep the path free of fragments. Reject combinations with note selections. Keep the [custom view bridge](../shared/bridge.ts) restricted to ordinary notes.
5. Use disposable fixtures for text, scanned and mixed pages, Cyrillic text, a long PDF, a narrow tab, changed or deleted sources, oversized, password-protected and damaged documents. Verify useful errors, bounded resource use, byte-identical originals and no new history entries from reading. Replace expectations of disabled files and inert citations in the [knowledge](../test/release-knowledge.test.ts) and [copy](../test/release-copy.test.ts) journeys with actual navigation checks. Preserve independent Codex text extraction and undo checks.

Update [notes](../docs/product/notes.md), [workspace](../docs/product/workspace.md), [knowledge](../docs/product/knowledge.md), [search](../docs/product/search.md), [technical design](../docs/architecture/design.md#documents-and-images), [agent tools](../docs/architecture/tools.md) and [operations](../docs/operations/README.md) for supported links, offline assets, limits and failure cases. Keep PDF contents out of the workspace index. No new tab controls or external viewer required.

## Plan

- [x] Enable checked PDF reads, page links and the existing window command.
- [x] Package PDF.js and the local worker and integrate the read-only reader.
- [x] Verify file navigation, citations, rendering, limits and failure cases with disposable fixtures.
- [x] Update the guides, deployment notes and architecture and run the project checks.
- [x] Resolve independent review findings and record the result.

## Log

- This branch starts at the completed tq8g commit because the viewer depends on its preview API and navigation. Both branches await approval before merging into main.
- Use the existing PDF.js dependency with a separate browser worker. Load the reader only when a PDF opens. Package local character maps, fonts and JavaScript decoders to work under the current content policy without external requests. Embedded controls and actions stay disabled.
- Bound reads at 32 MiB, page placeholders at 10,000, individual embedded images at 33,554,432 pixels and base canvases at 8,388,608 pixels. These limits trade support for unusually large documents for predictable resource use. PDF.js can draw extra detail at the device resolution. Keep only the position and zoom for each navigation entry at its current revision. Reload starts at page one.
- Disposable Chromium checks covered text, scans, mixed pages, Chat, moves, copied workspaces, restart, password requests and invalid files. Also checked Cyrillic page links at desktop and narrow widths and repeated rapid transitions in Chromium and WebKit 2388. Both released the PDF worker without page errors.
- Review reproduced a displaced last page when its neighbor was taller. Reserve room to align the final page at the top, measure the target and its neighbor before jumping and keep the controls mounted during loading. Both engines now align the target after a link, direct entry and Forward at 390 × 700.
- Review also found that excessive scroll heights could show the wrong page and damaged scans could appear blank. Reject truncated scroll ranges and report failed image and stream messages from the pinned worker. These messages can change across versions, so the [upgrade check](../docs/operations/README.md#offline-pdf-reader) covers them. The reviewer verified all fixes.
- Two early runs ended with SIGTERM. A completed run passed 350 of 351 tests and reproduced [diar](diar-keep-keyboard-focus-on-the-intended.md) in the Files menu. That keyboard test passed seven times on its own and three times in its file. No change to its behavior or tests.
- Validated and regenerated LikeC4. The diagram output stayed unchanged. The final `bk check && npm test && npm run build` passed with no skipped tests.

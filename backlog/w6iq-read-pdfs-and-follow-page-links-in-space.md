---
status: todo  # todo | done | dropped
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

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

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

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

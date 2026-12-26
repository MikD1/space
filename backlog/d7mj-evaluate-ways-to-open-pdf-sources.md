---
status: done  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Evaluate ways to open PDF sources

## Summary

Explore how a reader can check the original document behind a citation. Compare previewing a PDF, opening a page in Space and handing the file to an external application.

## Decisions

- Respect the distinction between the browser and the VM that stores the document.
- Use the original file and a page number when available to make citations checkable.
- Keep document access useful without a connected agent.

## Outcome

Choose a local PDF reader in the existing Space tab. Open the first page from **Files** or the cited page from a note or Chat. The reader can check the original and go back without downloading a copy from the VM. [tq8g](tq8g-read-text-files-and-images-in-existing.md) covers shared file navigation and [w6iq](w6iq-read-pdfs-and-follow-page-links-in-space.md) covers PDF display and page links.

This evaluation used code and documentation. Browser behavior, memory limits and rendering quality remain to be verified during implementation.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Trace a PDF from Files, a note and a chat citation. Check moves, missing files, bad page numbers and untrusted or oversized documents against the [attachment rules](../docs/product/notes.md#attachments-and-images). Record a preferred entry point, access constraints and expected product and operations changes. Text recognition is separate.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

| Approach | Reading a citation |
| --- | --- |
| External application | The host cannot open a VM path directly. A download creates a second copy and navigation leaves Space. |
| Built-in browser viewer | Requires little viewer code, but [inline display depends on browser support](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/pdfViewerEnabled). With it disabled the reader may get a download. |
| Bundled PDF.js | [Viewer components](https://github.com/mozilla/pdf.js/blob/master/examples/components/simpleviewer.mjs) let Space control page selection and zoom offline. The browser build needs a local worker and support assets. [Render only visible pages](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions#i-want-to-render-all-100-pages-in-a-document-at-a-high-resolution-is-it-a-good-idea) to limit memory use. |

[Files](../client/files.tsx) currently disables the PDF row. The [parser](../shared/markdown.ts) separates the page fragment from the file path. [Note and Chat rendering](../client/editor.tsx) currently shows the target as a tooltip. The [repair test](../test/markdown.test.ts) preserves the fragment and [Chat repairs](../server/citations.ts) reuse the same destination writer. Existing [PDF extraction](../server/tools.ts) reads text for Codex independently of the browser.

Keep the original inside the workspace. Check the session, allowed path, revision and size before sending bytes. A bad page must produce a visible warning, and a missing source must stay unavailable. The [PDF task](w6iq-read-pdfs-and-follow-page-links-in-space.md#spec) lists packaging, isolation and recovery checks.

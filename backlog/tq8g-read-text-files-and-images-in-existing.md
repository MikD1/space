---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Read text files and images in existing Space tabs

## Summary

Open a map, a CSV export or a JSON file in Space to check it alongside a note. Choose it in **Files** or follow a local link in a note or Chat. The [feature brief](tq8g-read-text-files-and-images-in-existing/product.md) also covers the [PDF reader](w6iq-read-pdfs-and-follow-page-links-in-space.md) that builds on this work.

## Decisions

- Use the same tab controls as notes so readers can return to their place with **Back**.
- Fit images inside the tab and let the reader see them at their original size to check small details.
- Show plain text as written, with selection and copying. Keep separators, indentation and line breaks intact.
- Leave originals unchanged. Reading works offline without starting Codex or adding files to note search.

## Outcome

Open images and plain UTF-8 files from Files or local links in notes and Chat. [Read files](../docs/product/workspace.md#read-files) covers resizing, copying and limits. Space shows up to 1 MiB of text and accepts images up to 20 MiB. Other binary files show details. [PDF support](w6iq-read-pdfs-and-follow-page-links-in-space.md) follows separately.

Independent review passed after fixes. The full offline check passed 339 tests and the build. After review, the build and 16 focused tests passed, including two new regressions. No live model calls or new follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Build the text and image parts of the [brief](tq8g-read-text-files-and-images-in-existing/product.md). No prerequisite. Keep PDF rows and links inactive until [w6iq](w6iq-read-pdfs-and-follow-page-links-in-space.md), even when their bytes pass the UTF-8 check. Preserve the [current PDF test](../test/release-knowledge.test.ts) at this stage. Protected records stay with [f78j](f78j-show-all-space-entries-and-preview.md).

```mermaid
flowchart LR
  F[Files] --> N[Existing tab navigation]
  L[Note and Chat links] --> N
  N --> M[Existing note or view]
  N --> R[Read-only file]
  R --> S[Workspace service]
  S --> T[Plain text]
  S --> I[Image]
  S -. w6iq .-> P[PDF]
```

1. Extend [Files](../client/files.tsx), [navigation](../client/window.ts) and [tab storage](../server/tabs.ts) without adding controls. Preserve ordinary click, keyboard activation, modifier click, the existing menu, tree reveal, Back and Forward, independent scroll positions, moves, undo and restoration. Keep previews out of Markdown drafts, edit mode, note history, pins and task parsing. Test old tab snapshots, missing targets and extensionless files named `blank` or `history` alongside the corresponding Space tabs. Use unambiguous file identities in memory and on disk.
2. Follow existing [Markdown targets](../shared/markdown.ts) relative to a note or to the workspace root in Chat. Test reference links, encoded names, hidden but accessible attachments, a moved file and a missing target. Preserve inline images, image drag into notes, wiki links, external links and saved views. Reuse the window `open` command for permitted files. Keep note selections and custom view permissions unchanged.
3. Use session-bound reads with revision checks. Load content on demand and bound reads before transferring large files. Refresh changed files and discard stale replies. Keep protected paths, unsafe links and Git internals inaccessible. Verify that opening a preview transmits no file contents to Codex or custom views and creates no history entry.
4. Display the six image formats in the brief, including uppercase extensions. Test fitting and actual size in a narrow pane. Show other UTF-8 text with a monospaced font, line numbers and copyable content, including an empty file, extensionless text, CSV, JSON, HTML and scripts. Render text literally. Clearly mark truncated text and unreadable, unsupported or corrupt files. Avoid splitting UTF-8 characters at the limit. Show name, type and size for unsupported binaries.

Use disposable browser and service fixtures. Update the [workspace](../docs/product/workspace.md) and [notes](../docs/product/notes.md) guides, [design](../docs/architecture/design.md), [tab data model](../docs/architecture/data-model.md) and [window commands](../docs/architecture/tools.md#window-controls). Document actual limits. No new picker, search index, editor, table or JSON formatter.

## Plan

- [x] Integrate ordinary files with existing navigation, links and tab restoration.
- [x] Read bounded data at a checked revision and display text, images and file details.
- [x] Cover the service and browser flows with disposable fixtures.
- [x] Update the guides and architecture and run the project checks.
- [x] Resolve independent review findings and record the result.

## Log

- Separate the tab kind from the real path. Prefix stored non-Markdown paths with `file:` so files named `blank`, `history` or `view:tasks` can coexist with the corresponding tabs. Existing Markdown paths remain literal.
- Use a read-only CodeMirror instance for selectable, numbered text with virtual scrolling. Limit previews to 1 MiB of text or 20 MiB per image to bound transfer and browser memory. Text beyond the prefix requires another reader. The original stays intact.
- A disposable Chromium check reproduced the missing menu action before integration. Tests cover local note and Chat links, copying, all six image formats, moves, stale responses, protected paths and tab restoration. CSV and PNG also opened in WebKit 2388.
- Review found that renaming to an unavailable format could display the start page, a missing file was called a note and a wide line far down a file lost its horizontal position. Show errors inside the preview and use a revision-specific CodeMirror scroll snapshot for both axes. Both position tests passed twice more. LikeC4 validation and regeneration left diagrams unchanged.

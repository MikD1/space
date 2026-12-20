---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Write and organize linked notes with reversible history

## Summary

Use Space as an everyday notebook without an agent. Open several notes, edit Markdown, move folders with their links, add images and compare earlier versions. A failed save must leave the draft available for recovery.

## Decisions

- The first release shows one row of tabs and a single active document, with Files and Chat on the sides.
- Notes remain ordinary Markdown. A move, its heading change and its link repairs undo together.
- Only the user can confirm deletion. Undo must preserve subsequent writing.

## Outcome

The notebook now opens multiple tabs, autosaves shared Markdown drafts and compares complete versions. Moves update links, images and local tab references together. A disconnected draft survives a replacement at the same path. Space verifies incoming references directly, so an unreadable Markdown file can block a move or deletion preview. The image transfer limit is 32 MiB for the JSON request.

---

# Agent notes

## Spec

**Prerequisites** — [3vgy](3vgy-workspace.md) integrated. Extend its shared action catalog, write pipeline and real UI. Use the [prototype](../docs/product/mockup.html#editor) for interaction and visual details under the [first-release limits](../docs/architecture/design.md#scope-beyond-the-demo).

**Delivery**

- Match the [window guidelines](../docs/product/README.md#interface-guidelines), [file browser](../docs/product/README.md#file-browser) and [tab behavior](../docs/architecture/design.md#tabs-and-navigation). Include narrow-screen panels, keyboard access, resizing, accessible icon controls, sorted tree, creation, rename, folder icons, drag and menu moves, and hidden-by-default `.space`. Keep protected records inaccessible. Register the visibility command for the next task's overlay.
- Implement per-tab navigation, modifier clicks, Back and Forward, independent position and shared note buffers. Atomically persist ordered targets and active position in local `.space/tabs.md`. Restore surviving targets, including duplicates, without replaying actions. Keep temporary state in the session.
- Deliver [CodeMirror editing and reading](../docs/architecture/design.md#editing-and-reading-markdown) with a shared source-range parser for headings, quotes, links, lists, images and task controls. Preserve selection, formatting and line endings. Render Markdown safely. Autosave on pause and flush on blur, explicit save and close. Wait for acknowledgment, retain dirty buffers on error and support conflict comparison.
- Implement [heading synchronization](../docs/product/README.md#filenames-and-headings), exact [note links](../docs/architecture/design.md#internal-note-links), suggestions and [attachment handling](../docs/architecture/design.md#documents-and-images). Repair verified references and navigation atomically with moves. Provide hooks for later view sources, pinned notes and citations. Verify incoming references directly until the index is complete.
- Deliver [deletion previews and recovery](../docs/product/README.md#deletion-and-recovery) and [Change history](../docs/product/README.md#change-history) with workspace and note scope, origin, time, assignment grouping, changed lines and paths, full prior versions, comparison and shared undo state. Observe external versions without duplicating them. Keep automatic tab and transcript saves out of the timeline.

**Acceptance**

1. Exercise creation, existing notes in read mode, duplicate tabs, independent Back history, missing targets at restart and closing the last tab. No navigation creates a change entry.
2. Reject a [duplicate H1](../docs/product/mockup.html#heading-conflict) without losing body edits. Test independent headings, fenced examples, identically named notes and unresolved short links. Move a folder containing a linked note and an image. Verify references, bytes and a single undo across reload.
3. Paste or drop a new image and reuse one from Files. List a PDF without a viewer. Confirm folder deletion only after showing counts and references. Cancel, restore, handle an occupied name and require fresh confirmation on redo.
4. Disconnect during editing, change the same file externally and reconnect. Keep both versions available. Compare the earlier revision, undo an unambiguous change while retaining later text and show `Kept` for ambiguity.

## Plan

- [x] Implement the window, tree, keyboard and pointer navigation, panels and local tab restoration.
- [x] Deliver the shared Markdown parser, source editor, reading mode and draft reconciliation.
- [x] Add file operations, link and image repairs, synchronized headings and deletion previews.
- [x] Wire the complete history UI and notifications to the shared API and test external edits.
- [x] Automate the browser and filesystem acceptance cases. Compare wide and narrow layouts with the prototype.
- [x] Update product, architecture and recovery docs, run checks, complete review and record the Outcome.

## Log

The [prototype guide](../docs/product/README.md#interactive-prototype) distinguishes first-release interactions from demo-only split panes, workspace switching and the launcher.

- Local tabs keep the last observed move ID with the ordered targets. The next load can follow a move committed before a crash without replaying a window command. A clone starts with no tabs.
- Direct Markdown scans verify incoming links before changes, including while search is unavailable. This adds latency to moves in large folders. Undo rescans for links added after publication.
- History follows recorded moves to compare current text. It refuses to modify a replacement at a reused old path. A separate regression exercises a rename, new incoming link, undo and redo with subsequent writing.

- Compared production and prototype in Chromium at 1240 and 390 CSS pixels. Kept the single tab row and overlay panels. Kept explicit save status and a button alongside automatic saves.
- Browser checks cover duplicate restoration, independent Back, closing all tabs, scoped comparison and selective undo, image drop and reuse, raw HTML, invalid heading recovery and narrow-screen folder deletion preview. One run missed Compare when blur changed its position. Keep the comparison action stable during a conflict.
- Independent review found five defects. Added regressions and fixes for undo after deletion and recreation, bracketed link targets, independent headings matching a later filename, exact image destination spelling and a dirty draft displaced during reconnect.
- bk check, npm test (48 passing) and npm run build passed with Chromium and disposable Git workspaces. Repeated the reconnect flow. Checked link suggestions, keyboard rename, drag, icons, missing targets, duplicate tabs, heading validation, selection, mixed line endings, attachment reuse and change comparisons. Validated and exported LikeC4. The prototype remains unchanged.

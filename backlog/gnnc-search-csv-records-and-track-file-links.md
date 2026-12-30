---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-31
---
# Search CSV records and track file links in Space

## Summary

Find a matching CSV row in Search Space and open the table at the match. Keep explicit relative paths to notes and attachments valid when files move. Let views load local images directly, including covers for records that have no note.

## Decisions

- Search saved records in All or CSV. Highlight the matching cell only if the table still matches.
- Treat a whole cell starting with `./` or `../` as a path relative to the table. Views need no column declarations.
- Keep ordinary click for editing. Ctrl or Cmd with a click opens a linked file in a new tab.
- Use existing move, delete and undo flows. Let Codex check links without adding a backlinks panel or changing the graph.
- Views can read supported workspace images directly. Replace the old API without a compatibility layer.
- Leave row quotations and automatic conversion of plain paths out of scope.

## Outcome

[Search Space](../docs/product/search.md#find-a-csv-record) opens saved CSV records at the matching cell. Space follows and repairs [explicit file links](../docs/product/workspace.md#link-files-from-csv), warns before deletion and lets Codex [check for missing files](../docs/architecture/tools.md#editing-csv-files). Views can display local images without a note. The graph and prompt controls are unchanged.

Space uses one format for saved file tabs, one Codex driver contract and the [path-based image API](../sdk/README.md#reads). Existing test workspaces may need to reopen notes or saved views and update image calls to `Space.ui.imagePreview(path, alt)`. Plain paths remain text. No automatic migration or follow-up task was added.

All 402 offline tests and the build passed. Independent review covered implementation and documentation. No authenticated model calls were made.

---

# Agent notes

## Spec

Implement the [agreed brief](gnnc-search-csv-records-and-track-file-links/product.md). Reuse the CSV parser, revision checks, search coverage and workspace path restrictions. Check file references on disk during moves and deletion previews. Include record locations and missing targets in agent queries. Keep ordinary notes, tasks, the graph and protected paths isolated. Exercise the browser and service with disposable data and simulated services. Update guidance, product, SDK, architecture and operations docs.

## Plan

- [x] Index records and report skipped tables.
- [x] Open search hits and follow cell links in the browser.
- [x] Repair paths and include CSV references in file operations and undo.
- [x] Expose CSV link checks to Codex and update image access for views.
- [x] Remove prior Space format and API support, including persisted tabs and Codex requests.
- [x] Align guidance, SDK and project docs with the new behavior.
- [x] Run project checks, review independently and resolve findings.

## Log

The developer requested one initial Space contract throughout. Use one file target encoding in saved tabs, one request identity format and one image query shape. Test workspaces may need to reopen tabs and update view code. Leave their files untouched.

CSV search uses the current table limits and only matches inside a single data cell. Codex checks links on the saved files so a target change is visible without editing the table. Views can read supported images by path. Bound the read at 20 MiB and check the image container before returning bytes.

Independent review found that undo could misidentify an originally missing link after a table rename or a row deletion. The repair now follows recorded table moves, rejects reused identities and matches complete rows before individual fields. Repeated identical rows have no persistent identity. A separate fix reports unreadable directories during workspace checks while allowing checks of a known table. Regression tests and a second review confirmed the fixes.

The Codex driver requires a model catalog, an explicit model and effort at turn start, and an item ID for each message event. Tests use the same contract. The first full run exposed two stale test fixtures and a race between opening a tab and sending a window command. Updated the fixtures and waited for tab persistence. The final `bk check && npm test && npm run build` passed. Validated the LikeC4 model and regenerated its Markdown.

Checked search, highlights and link navigation in Chromium and WebKit with disposable files. Copies of seven sample CSVs gave 170 records, 457 distinct queries and 954 verified results. On a separate copy with explicit prefixes and simulated targets, all 39 links survived moves of a note, cover and table. Undo restored the exact CSV bytes.

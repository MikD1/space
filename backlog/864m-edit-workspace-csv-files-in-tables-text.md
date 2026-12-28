---
status: done
priority: p2
created: 2026-12-28
---
# Edit workspace CSV files in tables, text and custom views

## Summary

Keep one editable CSV file in the workspace. Check or correct data in a table, switch to its text and build custom views that can update the same records.

## Decisions

- A CSV opens as a table. Use the same pencil and book as in notes to switch to the source and back.
- Keep row and column actions on the grid edges. A click edits a cell with a caret and a soft background. Leave out the blue selection frame and status bar.
- Let the file editor manage columns. Custom views can change values, add rows and remove rows.
- Use the existing text tools for Codex. Changes must be reviewable and reversible.

## Outcome

Space now [edits CSV files](../docs/product/workspace.md#edit-csv-files) in a table and a text editor with shared autosave, conflict comparison and undo. [Custom views](../sdk/README.md#csv-files) read the same records and can edit cells, insert rows or remove rows. Sorting leaves source positions intact. A stale revision blocks the write. Codex can use existing text tools or the shared record actions.

Editing requires an ordinary UTF-8 CSV outside `.space/` up to 1 MiB. The table allows 1,000 columns and 100,000 fields including the header. Malformed or overly complex tables open as text. Larger text files retain a read-only preview.

All 382 tests passed with disposable workspaces and deterministic services. The build, backlog and LikeC4 checks passed. Independent review raised five findings, all resolved. A final run of 33 CSV and preview checks passed, including a click at the edge of a wrapped row. Verified the SDK example in Chromium and a table edit, source switch and save in WebKit. No authenticated model calls or follow-up tasks.

---

# Agent notes

## Spec

Implement the [brief](864m-edit-workspace-csv-files-in-tables-text/product.md) and the agreed [offline prototype](864m-edit-workspace-csv-files-in-tables-text/mockup.html). Spending illustrates a custom view and should stay an example.

```mermaid
flowchart LR
  Editor[Table and text] --> Draft[Workspace draft]
  View[Custom view] -->|Read rows or invoke a named edit| Bridge[View bridge]
  Bridge --> Service[Workspace service]
  Draft --> Service
  Codex -->|Read, save or patch| Service
  Service --> CSV[CSV file and Git history]
  Service -->|Revision updates| Editor
  Service -->|Refresh| View
```

Open ordinary CSV paths from Files, links, restored tabs and custom views. Share parsing, preserve cell strings and formatting and handle malformed or incomplete sources safely. Use autosave and existing conflict recovery. Resolve view edits by original record and file revision, even after sorting. Honor the existing interaction, workspace path and history rules. Keep notes, search, protected files and unrelated previews intact.

Exercise the scenarios with disposable data and simulated model calls. Update workspace, history, views, SDK, agent and architecture guides, including any operational limits. Exclude spreadsheets, formula evaluation, automatic imports and live service configuration.

## Plan

- [x] Share lossless CSV parsing and targeted edits between the editor and service.
- [x] Connect CSV drafts, text tools, revision-checked view operations and history.
- [x] Build the agreed table and text editor, integrate tabs, links and navigation.
- [x] Exercise the editor and a custom view against the same file.
- [x] Update product, SDK and architecture documentation.
- [x] Run the project checks, review independently and resolve findings.

## Log

Use the existing full text preview boundary for editing in the browser. A CSV beyond 1 MiB retains a labeled read-only preview so a partial file cannot replace the original. Restrict editable paths and view access to ordinary files outside .space. For other originals, the user can move the CSV into an ordinary folder.

Use source positions and the content revision for view writes. This works even with repeated records and avoids new columns or metadata. The tradeoff is that a view must re-read after any change. Undo after later edits requires intact, unique records. This prevents a partial undo from silently changing a different price.

Limit the table to 1,000 columns and 100,000 fields to bound parsing and layout costs. Larger tables within the byte limit can still be edited as source. Only visible rows and columns plus a small margin are rendered.

Independent review found mixed record endings that could collapse a blank line or change a multiline field, a click target that moved on blur, an outdated revision during immediate rename and a focus change on automatic source fallback. Preserve physical line endings across replacements, keep the target stable until click, follow this window's acknowledged CSV write and leave unrelated input focused. Cover each with a regression test.

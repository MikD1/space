---
status: todo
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

## Log

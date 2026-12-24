---
name: space-view-review
description: Review and exercise a Space view for accessible interaction, current data, discoverable actions, shared settings and undo.
---

# Review a Space view

Compare the implementation with the installed [API 1 reference](../../README.md) and the user's request. Run the same checks for a canvas, fully custom HTML and shared components. Use a disposable workspace for checks that change data. Keep evidence of the original source and history.

- **Offline opening.** Check that **Views** lists the implementation once. Open it without Codex or internet. Restore the tab, refresh and inspect a revision as text. Verify the source and history stay unchanged. Look for external scripts, fonts, requests, passive writes and synthetic events.
- **Reading.** Exercise empty and missing sources, long text, duplicate names, additional pages and partial indexing. Edit a source independently and check the new result. Ensure an outdated read cannot replace a newer result.
- **Navigation.** At a narrow width, use Tab, Shift+Tab, Enter, Space, arrows and Escape as appropriate. Verify visible focus, meaningful labels, no clipped controls, and a keyboard path for dragging. Open the source and return to check filters and selection. For links, open a repeated mention and verify that a stale revision cannot take the user to a different passage.
- **Action discovery.** Inspect the current instance through Space. Match selected paths and ranges, settings, filters, operation descriptions and exact arguments to the visible controls. Check that the selected item changes when its cover or row is selected. Identify any divergence between a custom gesture and the corresponding published operation.
- **Edits.** Activate a control once. Verify the intended source fragment, one history entry and every occurrence, including in other tabs. Undo once and redo. Verify stale references fail safely. Deletion must wait for host confirmation. Distinguish a real input test from an assignment invocation test.
- **Shared code.** Save two variants with different filters. Change the implementation once, select a new option in only one tab and undo the update. Verify fallback settings, independent filters and intact source notes. In a disposable copy remove both files, reopen from **Views** after restart and check the initial settings. Save another file. Reopen a copy with `.space` and `.git` and check recovery for missing or incompatible code.

Report reproducible defects with the affected file, steps, expected result and actual result. List checks that remain unverified separately.

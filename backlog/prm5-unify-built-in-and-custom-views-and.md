---
status: todo  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Unify built-in and custom views and simplify saved variants

## Summary

Today the first save of Knowledge Graph copies its code into the workspace. A user who only wanted to remember folder colors can then miss graph improvements in the next Space release.

Let users save as many named variants as they want, keep their settings through Space updates and make a separate copy only when they want to customize how the view works.

## Decisions

- Keep one entry per view in **Views**. Each file in **Files** opens a named variant with its own settings.
- Give all views the same opening and saving behavior. Space maintains built-in views. The workspace owner or Codex maintains custom views.
- Keep the name, icon and defaults together with each view's implementation.
- Use the filename as the saved variant's name. Renaming it leaves the original view and other variants alone.
- Separate **Save view**, **New view** and **Duplicate view**. Saving settings keeps the original implementation. Duplicating creates independently editable code.

## Outcome

---

# Agent notes

## Spec

Build on [the view catalog](s2nb-keep-all-views-in-the-views-tab-with.md), [custom views](j6si-views.md) and [Knowledge Graph](eyqi-explore-a-graph-of-linked-notes.md).

### 1. Views and saved variants

A view defines how to display live data. A variant specifies how to open that view. **Views** lists each view once by stable ID and opens it with its defaults. A view can have zero or more files in any ordinary workspace folder. Opening or browsing creates no files.

For example, **Studio Board** can have both `Projects/Studio Board.view.md` and `Projects/Open Work.view.md`. Both use the same code. Each retains its own filter. Removing the last file leaves the original available after restart.

### 2. Two origins

| Origin | Examples | Code and updates |
| --- | --- | --- |
| Built-in | Tasks, Task overview, Bookshelf, Knowledge Graph | Space ships and updates the implementation. Saved variants pick up compatible improvements and retain their settings. |
| Custom | Studio Board, a user's own graph | The workspace holds the implementation under `.space/views/<id>/`. Edits by the user or Codex affect variants that reference that ID. |

Keep rendering technology internal. Tasks can stay in React. SDK views from either origin use the same isolated runtime. Use consistent catalog, naming, navigation and save behavior for both origins.

### 3. One layout for SDK views

Use the same directory structure in the Space distribution and in the workspace. The directory name supplies the ID. For example, `graph/` contains `view.md`, `index.html`, `styles.css` and `view.js`.

Replace `api.md` with a description in `view.md`. Keep the catalog name, API version, icon and initial settings together. Preserve structured source paths where needed.

```markdown
# Knowledge Graph

- API: 1
- Icon: network
- Settings: {}
```

Read metadata without executing view code. Use it for names and icons in **Views** and tabs. Remove duplicated per-view names and icon choices from server and client code.

### 4. Simpler saved files

Use the filename without `.view.md` as the display name in **Files** and on tabs opened from files. Store the view ID and the settings needed to reopen the variant. Omit the duplicate title and implementation code. For example, `Travel.view.md` can contain the following.

```markdown
- View: graph
- Settings: {"folderColors":true,"arrows":true}
```

Keep saved settings independent of transient tab state. Preserve source and folder references across moves, relative date filters in Tasks, and the ability to reopen and undo changes offline.

### 5. Separate saving, creation and duplication

| Action | Expected result |
| --- | --- |
| **Save view** | Create a new settings file for the current view. Even the first save of a built-in view leaves its code in Space. |
| **New view** | Create an original workspace implementation with its own ID, name and defaults. Preserve the existing first-file workflow for manual and Codex creation. |
| **Duplicate view** | Copy an editable SDK implementation to a new workspace ID. Give the copy its own name and defaults. Leave the original and its existing variants intact. |

Verify the distinction on a disposable workspace. Save two graph variants with different options, upgrade the shipped graph and check that both use the improvement. Duplicate the graph, customize the copy and confirm that only its variants change. Keep the same distinction in the user interface and the operations available to Codex.

**Compatibility and verification**

- Cover existing `api.md` definitions, saved files with headings, Tasks files and previously copied SDK examples. Preserve user edits when a local ID matches a built-in ID. Define how to handle uncertain ownership before converting existing copies. Never silently overwrite or discard local code.
- Check independent names and settings, moving and deleting files, recovery after restart, undo and a portable workspace copy. Update the [views guide](../docs/product/views.md), [SDK](../sdk/README.md), agent guidance, [design](../docs/architecture/design.md#view-files), data model and operations guidance together.

## Plan

## Log

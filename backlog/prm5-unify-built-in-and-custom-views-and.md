---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Unify built-in and custom views and simplify saved variants

## Summary

Today the first save of Knowledge Graph copies its code into the workspace. A user who only wanted to remember folder colors can then miss graph improvements in future Space updates. Tasks runs as a separate screen outside the view SDK.

Ship only Tasks and Knowledge Graph. Run both the same way as custom views. Users can save any number of named variants and keep their settings through Space updates. Codex can read either view's code and use it to create a new one.

## Decisions

- Keep one entry per view in **Views**. Each file in **Files** opens a named variant with its own settings.
- Keep two built-in views, **Tasks** and **Knowledge Graph**. Remove Bookshelf and Task overview from Space.
- Run all views through the same SDK. Space maintains built-in views. The workspace owner or Codex maintains custom views.
- Keep the name, icon and defaults together with each view's implementation.
- Use the filename as the saved variant's name. Renaming it leaves the original view and other variants alone.
- **Save view** saves settings for an existing view. **New view** creates an independent view. Codex can already use an existing view as a starting point, so no duplication command is needed.
- Support only the new view formats. Space is still in testing ahead of its first release.

## Outcome

Tasks and Knowledge Graph now use the same SDK, catalog, tabs and settings files as custom views. **Save view** preserves a named set of settings. **New view** creates independent code. Space ships only the two built-ins. The [views guide](../docs/product/views.md) and [SDK guide](../sdk/README.md) describe both workflows.

**Back** restores the previous tab settings after a save. Long task lists switch from loading more rows to paging to stay within the SDK limits. Space supports only the new view formats.

All 215 tests, the build and the backlog check passed. Independent review confirmed the original four fixes and the layout correction for saved task lists. The local stand has a fresh sample workspace with two custom views and eight saved variants. No follow-up tasks remain.

---

# Agent notes

## Spec

Build on [the view catalog](s2nb-keep-all-views-in-the-views-tab-with.md), [custom views](j6si-views.md) and [Knowledge Graph](eyqi-explore-a-graph-of-linked-notes.md).

### 1. Views and saved variants

A view defines how to display live data. A variant specifies how to open that view. **Views** lists each view once by stable ID and opens it with its defaults. A view can have zero or more files in any ordinary workspace folder. Opening or browsing creates no files.

For example, **Studio Board** can have both `Projects/Studio Board.view.md` and `Projects/Open Work.view.md`. Both use the same code. Each retains its own filter. Removing the last file leaves the original available after restart.

### 2. One SDK for both origins

| Origin | Examples | Code and updates |
| --- | --- | --- |
| Built-in | Tasks, Knowledge Graph | Space ships and updates the implementation. Saved variants pick up compatible improvements and retain their settings. |
| Custom | Studio Board, a user's own graph | The workspace holds the implementation under `.space/views/<id>/`. Edits by the user or Codex affect variants that reference that ID. |

Use one path for discovery, opening, isolated execution, saving, navigation and tab restoration. Both origins use the same public SDK, permissions and checks on actions. Keep the implementation and defaults of each view in its own directory.

Move [Tasks](../docs/product/tasks.md#built-in-tasks-view) into the SDK alongside [Knowledge Graph](../docs/product/views.md#knowledge-graph). Remove its separate React screen, special tab target and saved-file format. Keep task indexing, queries and edits in the shared service so any view can use them. Handle any missing capabilities through the shared SDK or common window controls.

Preserve the Tasks layout, filters, grouping, pagination, date controls and keyboard behavior. Keep **Restore saved filters**, **Return to built-in Tasks**, incomplete index feedback and retry. Preserve Codex's ability to open Tasks with filters, inspect and adjust them, and restore the saved settings through the common view path.

### 3. One directory layout

Use the same directory structure in the Space distribution and in the workspace. The directory name supplies the ID. For example, `graph/` contains `view.md`, `index.html`, `styles.css` and `view.js`.

Replace `api.md` with a description in `view.md`. Keep the catalog name, API version, icon and initial settings together. Preserve structured source paths where needed.

```markdown
# Knowledge Graph

- API: 1
- Icon: network
- Settings: {}
```

Discover built-in and custom views from their directories. Read metadata without executing view code. Use it for names and icons in **Views** and tabs. Reserve built-in IDs for Space. Remove duplicated per-view names and icon choices from server and client code.

### 4. Simpler saved files

Use the filename without `.view.md` as the display name in **Files** and on tabs opened from files. Store the view ID and the settings needed to reopen the variant. Omit the duplicate title and implementation code. For example, `Travel.view.md` can contain the following.

```markdown
- View: graph
- Settings: {"folderColors":true,"arrows":true}
```

Use this format for every view. Store Tasks filters in `Settings`, retaining relative dates such as `Today`. Keep saved settings independent of transient tab state. Preserve source and folder references across moves and the ability to reopen and undo changes offline.

### 5. Save a variant or create a view

| Action | Expected result |
| --- | --- |
| **Save view** | Create a new settings file for the current view. Even the first save of a built-in view leaves its code in Space. Open the file in the same tab. **Back** returns to the previous view with its tab settings. |
| **New view** | Create a workspace implementation with its own ID, name and defaults together with its first settings file. Keep this workflow for both manual creation and Codex. |

Keep the existing Codex workflow. Read the source with `example` for `tasks` or `graph`, or `loadSource` for a custom view. Create a new view with `saveCustom` under a fresh ID. Add no duplication controls or commands to the UI or agent API.

### 6. Scope and verification

- Use the new formats throughout, including Tasks and test fixtures. Skip legacy readers, migrations and detection of previously copied SDK examples.
- Remove Bookshelf and Task overview from the distribution, SDK examples, reserved IDs, UI shortcuts and agent guidance. In an empty workspace, verify that **Views** and the agent catalog list exactly Tasks and Knowledge Graph. Custom views appear alongside them when added.
- In a disposable workspace, save two graph variants with different options. Verify that only the settings files were created. Upgrade the shipped graph and verify that both gain the improvement and keep their settings.
- Use the existing agent operations to read Tasks and create a working custom task list under a fresh ID. Change its code and verify that only its variants change. The built-in Tasks view and its saved variants stay intact.
- Run the [daily tasks journey](../test/release-daily.test.ts) through the SDK. Check saved filters across midnight and reconnect, source navigation with **Back** restoring scroll and filters, and date edits with undo. Test large lists within the SDK limits on published actions and state size.
- Replace dependencies on the removed views in SDK and release tests with small custom views created in disposable workspaces. Retain checks for repeated task rows, live selection and filters, shared code edits, isolation, undo and portability.
- Check independent names and settings, moving and deleting files, recovery after restart, undo and a portable workspace copy.
- Update the [views](../docs/product/views.md) and [tasks](../docs/product/tasks.md) guides, [SDK](../sdk/README.md), [agent tools](../docs/architecture/tools.md), [skills](../docs/product/skills.md), agent guidance, [design](../docs/architecture/design.md#view-files), data model and operations guidance together.

## Plan

- [x] Unify discovery, metadata, saved settings and operations for both origins.
- [x] Move Tasks into the SDK, unify tab navigation and remove the two retired views.
- [x] Exercise the two built-ins and custom views through the browser, agent API and release journeys.
- [x] Update product guides, SDK guidance, architecture model and operations.
- [x] Run project checks, review independently and resolve findings.
- [x] Replace the designated local test workspace, refresh the stand and verify the sample data.
- [x] Fix the collapsed Restore saved filters label and check saved task lists at desktop and mobile widths.

## Log

- Keep implementation metadata and code in the installation for Tasks and Knowledge Graph. Reuse the settings serializer and isolated frame for every view. New variants use `saveView`. Only `saveCustom` creates code. The workspace can use the names of retired examples. Early test formats are unsupported.
- Preserve the two former examples as private test fixtures to exercise editing the same task twice, custom selection and portability. They are outside the installation SDK.
- Saving a variant adds a history entry so Back can recover unsaved filters. Large lists use Previous and Next when loading more would exceed the limits on published actions or state. This bounds the number of rows available for scrolling at once.
- Fixed Unicode line separators in saved JSON, recovery instructions for a broken installation, date picker placement after a resize and the design description of file names. Independent review confirmed all four fixes. Validated and exported the LikeC4 model. Ran `bk check && npm test && npm run build` with deterministic agent substitutes. No authenticated model calls were made.
- At the developer's request, replaced the local `space-notes` workspace and removed its previous files and Git history. Tested filters, navigation, task edits and undo on a disposable copy. Restarted `space-test.service` on port 4317 and checked the catalog, five initial tabs and reload in Chromium. The sample contains 17 notes, 40 connections, 19 tasks and eight variants of four views. Field atlas and Studio board live only in the sample workspace.
- Reproduced the reported Restore saved filters layout in Production. The CSS `:only-child` selector ignored the visible text next to the SVG and forced the button to 30 px. Give `iconButton` a dedicated class and a minimum width, so labeled controls size to their text. The regression test failed before the fix and passed at 1280, 390 and 320 px afterward. Verified both labels on the local stand.

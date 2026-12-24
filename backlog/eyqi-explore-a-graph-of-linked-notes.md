---
status: done  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Build a custom view for the note graph and backlinks

## Summary

Open **Knowledge Graph** in **Views** to see how notes connect. Choose a note on the map or search by name or path. The **Links** button controls a panel of incoming and outgoing links with a passage for each mention.

For example, select Kyoto to see which trip plans mention it. Open a passage in the original plan, then use **Back** to return to the same selection and position in the graph.

## Decisions

- Start on the whole map without a selection. Use the Obsidian layout from the [prototype](eyqi-explore-a-graph-of-linked-notes/mockup.html), with larger nodes for notes referenced by more notes.
- Select a note without leaving the map. A click on the background clears the selection on the whole map. Dragging the background pans it.
- Only a button opens and closes the panel. Keep an open panel blank when nothing is selected so that selection never resizes the map.
- Supply the view offline with Space. Let views query the existing link index to avoid rereading every note and duplicating Markdown rules.
- Match full paths to distinguish namesakes. Browsing connections leaves notes and history untouched.

## Outcome

Open [Knowledge Graph](../docs/product/views.md#knowledge-graph) from **Views**. The map starts with the panel closed. Only **Links** changes its visibility. Clicking empty space in **All notes** clears selection and leaves an open panel blank. Use the [standalone prototype](eyqi-explore-a-graph-of-linked-notes/mockup.html) to try it without a workspace.

The [links query](../sdk/README.md#note-links) returns each occurrence, including its source revision and excerpt. Opening a passage checks the revision. **Back** restores the map and list. The map draws up to 180 notes at once, prioritizing connected notes. Search and passage lists cover the entire workspace.

Verified with disposable workspaces, including a 3,000-note folder, and reviewed independently. No signed-in model calls. The intermittent Files menu issue is tracked in [diar](diar-keep-keyboard-focus-on-the-intended.md).

---

# Agent notes

## Spec

This includes the backlinks workflow from [sdj8](sdj8-explore-backlinks-for-the-open-note.md). See the [brief](eyqi-explore-a-graph-of-linked-notes/product.md).

1. Ship Knowledge Graph as a [custom view](../docs/product/views.md). Add the read-only, paginated `links` query to [Space view API 1](../sdk/README.md#bridge) and the shared catalog. Return each ordinary note link with source path, revision, full occurrence range, target and surrounding excerpt. Support exact source and target filters, coverage and continuation. Follow [note link rules](../docs/product/notes.md#internal-note-links) including repeated Markdown references. Exclude images, examples, private files and view settings. Join targets against `sources` to distinguish unresolved links.
2. Keep the graph and lists in sync. Show isolated notes and a clear empty state for notes without backlinks. Keep large folders usable. Indicate incomplete results and unreadable notes. Refresh on `Space.subscribe` after edits, moves, renames and undo.
3. Offer keyboard navigation through a searchable list as well as the graph. Use a revision-checked `open` action with a source range to reveal a passage. Keep selection, panel state and graph position across **Back**. Handle a missing or changed source without opening an unrelated passage.
4. Verify offline in disposable workspaces with duplicate titles, repeated mentions, broken links, isolated notes and a large folder. Check panel geometry, moves, undo, and read-only browsing. Update SDK, agent guidance, product and architecture docs.

## Plan

- [x] Align the interactive prototype and brief with the chosen layout and manual panel.
- [x] Expose indexed links through the workspace and view APIs and guard source navigation.
- [x] Ship the graph and verify its offline browser workflows.
- [x] Update SDK, product, agent and architecture docs.
- [x] Run the project checks, review independently and resolve findings.

## Log

- The developer chose a working view and SDK together. Ship the graph as an API 1 example so it works without installing files in each workspace. Reserve the graph ID for new installations and respect existing workspace implementations.
- Start with the panel closed to leave room for the whole map. The user must open it once to see passages.
- Supply a revision when opening passages. After an edit a stale link may need a refresh, which avoids highlighting an unrelated line.
- Limit the rendered map to 180 nodes to keep layout and dragging responsive. Show the count and keep the full note list and all passages accessible by search. Distant clusters can be outside the visible subset.
- Prioritize connected notes on large maps so isolated files cannot hide the only links. Lists group by exact path and show 40 passages per page so one prolific source cannot exhaust the view's action budget.
- Review reproduced a lost selection when index updates preceded a rename event, missing passages after removal of a folded target, unavailable search during pagination and inconsistent handling of a case variant of the private directory. Preserve the source while awaiting remapping, show unresolved passages, serve search from the first source list and share the note path check. Each case has a regression test.
- Restore the map and panel after all pages arrive on Back. A preview of the first page could reset the list to its beginning when returning from the 201st passage. First-time visitors can search as soon as the path list arrives.
- Final checks passed with `bk check && npm test && npm run build` (204 tests). Validated and exported the C4 model. The offline prototype passed on Chromium and WebKit. Chromium exercised the working view, including the 3,000-note check. A review run timed out once during undo. Six individual reruns and 36 move and undo cycles passed.

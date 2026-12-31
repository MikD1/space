---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-31
---
# Simplify custom views with a reactive SDK and atomic CSV row edits

## Summary

Let custom views load and follow their sources, work with CSV columns by name, and save a whole row edit in one step. Shared controls and folder queries should remove repeated code from views such as Finance, Media Library, Travel and Health.

## Decisions

- Use one current SDK and API without support for older versions.
- Read columns by name, with optional checks at load time. Extra columns and reordered headers work.
- Save fields in one row together. Keep drafts on conflict and use one undo step.
- Track requested files and folders automatically and reuse unchanged data.
- Share local covers, file links, note and task collections, tabs, switches, search and filters. Views keep their own layout and calculations.

## Outcome

The [SDK](../sdk/README.md#watch-data) now tracks reads inside each watch, reuses unchanged data and collects notes and tasks across a folder. Views can combine tabs, segmented buttons, search, filters and local covers with their own layout.

The [expense editor](../sdk/recipes/expenses/view.js) uses named fields and saves one record in one undoable change. If a configured source moves during editing, Space disconnects the old view and keeps the draft visible for copying before reload.

The installed API was extended in place. There is no migration or compatibility layer. The four personal views were left untouched. No follow-up tasks were needed.

All 420 offline tests, the backlog check and the build passed. Independent review confirmed the fixes for multiline cells, typing during a save and moving a source during an edit. No authenticated model calls were made.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement the [agreed scope](gpu5-simplify-custom-views-with-a-reactive/product.md) within the existing isolated frame and public workspace operations. One interaction may apply one exact published edit to a single revision. Preserve untouched CSV fields and reject stale edits. Exercise the four scenarios with deterministic fixtures, including missing sources, refresh races, conflict and undo. Keep guides, examples, agent-facing schemas and the LikeC4 model current. Exclude real workspace changes, compatibility adapters and generated layouts.

## Plan

- [x] Add and test the single-row operation and CSV helpers.
- [x] Track source changes, load collections and test selective updates.
- [x] Add the optional controls and verify end-to-end view workflows.
- [x] Update SDK examples, product, architecture and agent documentation.
- [x] Run the project checks, independent review and fixes.

## Log

- Evolve the sole installed API in place. Introducing another version would require maintaining an upgrade path outside this task. Retain the current file marker and do not provide compatibility branches.
- Use disposable fixtures in place of the untracked examples so tests work on clean checkouts and personal files remain unchanged.
- Compare snapshots already present in the browser. The frame receives invalidations for queried files and source membership, keeping the full tree in the host. A reconnect drops cached data to catch missed events. The trade-off is a fresh read on reconnect.
- Scope tracked reads to the loader passed to a watch. Concurrent watchers cannot claim one another's dependencies, but calls made directly on Space remain one-off reads.
- Treat repeated optional CSV headers as unavailable by name and reject ambiguous edits. This avoids silently choosing the wrong column. A view can still inspect the positional data with the raw query.
- Keep the form and list separate in the example so a new result never replaces a draft. The narrow controls test now opens the view before resizing because Files is hidden at that width.
- Independent review reproduced three draft problems. Preserve original field strings when a browser normalizes line endings. Compare the submitted edit with the current form after acknowledgment to keep later input visible. Preserve a disconnected frame across source moves until the user reloads, since replaying a draft against a new path would risk changing another record.
- A second review confirmed the fixes. Each case has a browser regression check. The four SDK workflow tests passed three consecutive runs.

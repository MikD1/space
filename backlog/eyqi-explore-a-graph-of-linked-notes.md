---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Build a custom view for the note graph and backlinks

## Summary

Open **Knowledge Graph** in **Views** to explore how notes connect. Select a note on the graph or find it by name or path. See its outgoing links and the notes that link back to it, with the surrounding text for each mention.

For example, select Kyoto to see which trip plans mention it. Open a passage in the original plan, then use **Back** to return to the same selection and position in the graph.

## Decisions

- Build one offline [custom view](../docs/product/views.md) using the existing SDK. Keep the Space application and SDK unchanged.
- Select the note inside the view. Use full workspace paths to distinguish notes with the same name.
- Keep the graph and lists in sync. Browsing connections leaves notes and change history untouched.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

This includes the backlinks workflow from [sdj8](sdj8-explore-backlinks-for-the-open-note.md). Deliver a workspace view that runs through [Space view API 1](../sdk/README.md#bridge).

1. Use `sources` and `read` to build one set of directed links between ordinary Markdown notes. The view API does not expose `references`. Resolve root-relative wiki links and relative Markdown links locally using the [note link rules](../docs/product/notes.md#internal-note-links). Ignore code examples. Distinguish unresolved targets from confirmed links.
2. Show isolated notes and an explicit empty state for notes without backlinks. Keep the view usable while scanning a large folder. Indicate incomplete results and unreadable notes. Refresh on `Space.subscribe` updates after edits, moves, renames and undo.
3. Offer keyboard navigation through a searchable list as well as the graph. Use the SDK's `open` action with a source range to reveal a passage. Preserve the selected note and graph position across **Back**. Handle a missing or changed source without opening an unrelated passage.
4. Verify offline in a disposable workspace with duplicate titles, repeated mentions, broken links, isolated notes and a large folder. Check that the graph and excerpts agree after a move and undo, and that browsing creates no history entries.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

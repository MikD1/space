---
status: dropped  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore backlinks for the open note

## Summary

Explore a list of notes that link to the current note. A user should be able to check the surrounding passage and return without opening a deletion preview.

## Decisions

- Match exact workspace paths to avoid false links between namesakes.
- Use the same confirmed references as link repair so moves give predictable results.
- Keep inspection read-only so exploring a link leaves history untouched.

## Outcome

Merged into [eyqi](eyqi-explore-a-graph-of-linked-notes.md) so the graph and backlinks share one custom view and the same link rules.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Draft the entry point, source excerpts and navigation using [link rules](../docs/product/notes.md#internal-note-links). Cover broken links, duplicate titles, renames, incomplete indexing, an empty list and Back. Record the reference query and UI changes needed. Graph rendering is separate.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore a graph of linked notes

## Summary

Assess when a graph helps someone navigate connected notes better than a list of references. Use a trip plan, places and reading notes as an example.

## Decisions

- Reuse the meaning of note links so a displayed connection can be checked in Markdown.
- Distinguish same-named notes by path to avoid merging unrelated topics.
- Compare a custom view with a built-in command before adding another navigation surface.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Coordinate the reference model with [sdj8](sdj8-explore-backlinks-for-the-open-note.md). Sketch opening a node and returning to the graph, missing targets, disconnected notes and a large folder. Provide a keyboard path and check move and undo behavior. Record a recommendation and dependencies here. The graph must not require editing notes.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

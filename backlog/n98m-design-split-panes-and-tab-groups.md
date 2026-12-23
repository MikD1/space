---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design split panes and tab groups

## Summary

Compare two notes or keep a task list beside its source. Specify how to split, resize, move and merge groups while keeping navigation predictable.

## Decisions

- Use the prototype as a starting point for placement and commands.
- Move navigation history with its tab so Back still works after a move.
- Share the draft when the same note appears twice to prevent conflicting edits.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Walk through [the task example](../docs/product/mockup.html) using Arrange tabs or search. Try Split right and Split down with one tab (same document) and several (previous tab beside the active one). Cover dragging, Move tab to other group, Stack groups, Arrange side by side, Merge groups and divider reset. Specify focus, last-tab closure, narrow screens, restoration and Codex navigation against [current tabs](../docs/product/workspace.md#tabs-and-navigation). Record agreed behavior and implementation slices here. Named templates are separate.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

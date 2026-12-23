---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design reusable window layouts

## Summary

Explore a named Research layout with a source on the left, notes in the middle and Chat on the right. Reuse the arrangement with different materials.

## Decisions

- Keep panel sizes, groups and view types separate from individual files, chats and reading positions.
- Only an explicit save should change a template so ordinary rearrangement is temporary.
- Consider text files in the workspace so users and Codex can maintain several layouts.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on the group model from [n98m](n98m-design-split-panes-and-tab-groups.md). Specify save, apply, rename and removal, including missing view types and a smaller window. Contrast applying a template with [automatic tab restoration](../docs/architecture/design.md#restoring-tabs). Demonstrate applying the same layout to two projects without overwriting drafts. Keep the proposal in this task until agreed.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

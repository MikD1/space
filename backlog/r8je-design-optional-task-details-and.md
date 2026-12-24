---
status: dropped  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design optional task details and lifecycle fields

## Summary

Decide how people could add a priority, separate description, additional status or completion date to a Markdown task. Identify which fields solve a real planning or review problem.

## Decisions

- Keep ordinary Markdown checkboxes valid so existing notes continue to work.
- Treat due and completion dates independently so postponing a task cannot change its history.
- Use one source line or associated note text across all occurrences to avoid duplicate tasks.

## Outcome

Dropped from the Space backlog because a custom task view can manage extra fields in ordinary Markdown notes.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Compare representations and filtering for each field using [current tasks](../docs/product/tasks.md). Trace completion, reopening, an unknown status, multiline descriptions, calendar boundaries and selective undo. Record compatibility with task queries, saved views, the SDK and Codex. Split agreed fields into independently testable follow-ups before changing the format.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

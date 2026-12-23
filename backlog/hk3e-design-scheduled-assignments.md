---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design scheduled assignments

## Summary

Explore running a chosen skill on a schedule, such as organizing Inbox once a week, without needing a new prompt every time.

## Decisions

- Require a deliberate choice of workspace, instructions and schedule so unattended work is predictable.
- Keep questions and deletions waiting for the user.
- Show each run separately so people can review what happened and undo it.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Trace enable, pause, edit and disable against [background assignments](../docs/architecture/design.md#background-assignments). Specify time zone, missed runs, overlapping runs, disconnected accounts and interruption. Include account usage disclosure and a way to stop work. Record a proposal and test cases here without starting live jobs.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

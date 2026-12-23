---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design a Telegram to calendar workflow

## Summary

Turn a commitment in a Telegram message into a task in the right note and add it to a calendar for the agreed date. Explore the complete interaction before choosing integrations.

## Decisions

- Preserve a reference to the original message so the commitment can be checked.
- Ask when the date or destination is ambiguous to avoid scheduling the wrong event.
- Show workspace and calendar results separately so a partial failure is visible.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Coordinate with [27wk](27wk-evaluate-connected-personal-information.md) on source access. Use sample messages to map selection, task creation, confirmation of calendar changes, time zones, missing permissions, retries and duplicate prevention. Explain what local undo can and cannot reverse. Record independent implementation tasks only after agreement. No external actions.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

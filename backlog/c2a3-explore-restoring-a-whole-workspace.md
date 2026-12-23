---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore restoring a whole workspace

## Summary

Explore recovery to a previous workspace state when reversing individual changes would be impractical. Compare it with existing backups and selective undo.

## Decisions

- Preserve later work in a recoverable copy to avoid silent loss.
- Preview affected files, conversations and settings before any change.
- Keep ordinary Undo independent of full recovery.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Use only disposable repositories. Compare restoring to a new folder with restoring in place. Trace external changes, uncommitted files, active assignments, unsaved drafts, ignored data, failure and cancellation. Record a recovery procedure and the trade-offs for [history](../docs/product/history.md) and [operations](../docs/operations/README.md#backups-and-restore). Never reset a real workspace.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

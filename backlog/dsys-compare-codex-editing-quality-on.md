---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Compare Codex editing quality on disposable workspaces

## Summary

Measure whether using Space actions changes how accurately Codex records a decision, moves a linked note or updates a group of tasks compared with editing files directly.

## Decisions

- Use identical disposable copies, requests, models and reasoning settings to make the comparison meaningful.
- Measure unintended edits and correctness alongside retries, elapsed time and token usage.
- Keep experimental direct writes separate from the live Space integration to preserve its safeguards.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Build on the [write path evidence](../docs/architecture/design.md#evidence-for-the-write-path). Define expected file contents and link targets for each case. Prepare a reproducible comparison using fixtures and report their limits. An authenticated model comparison requires explicit permission. Report live evidence separately or mark it unverified. Record results here without changing production write access.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

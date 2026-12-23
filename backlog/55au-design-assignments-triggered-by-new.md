---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design assignments triggered by new files

## Summary

Explore running an inbox skill when files arrive in a selected folder. Distinguish intentional new material from a sync burst or a move by the agent itself.

## Decisions

- Require explicit folder and skill selection to limit what starts work.
- Avoid loops and duplicate work when the assignment changes its own inputs.
- Preserve the same review, confirmation and undo as a manual request.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Walk through [inbox processing](../docs/product/knowledge.md#new-materials) with a partial copy, rapid replacements, many arrivals, a service restart and a disabled rule. Specify batching, review of skipped files, account use and cancellation. Compare shared controls with [hk3e](hk3e-design-scheduled-assignments.md). Record the design separately from implementation.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

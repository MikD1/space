---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore opening Search Space from other apps

## Summary

Assess a system shortcut for finding a note or starting a request while another application has focus. Compare bringing the existing browser window forward with a separate launcher.

## Decisions

- Keep typing local until the user expressly asks Codex.
- Make the target workspace visible to avoid sending material to the wrong one.
- Preserve pending drafts and return focus when the launcher closes.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Map [search behavior](../docs/product/search.md) to the host browser and VM. Check shortcut collisions, several open instances, a closed window, unreachable service and cancellation. Record supported environments, any host installation and the smallest viable workflow. Do not expose the service publicly.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Evaluate trust prompts for custom views

## Summary

Decide whether opening unfamiliar view code after a Git pull or folder copy should require consent. Space currently runs the current implementation in an isolated frame when the view opens.

## Decisions

- Compare a decision for a workspace with a decision for each code version.
- Consider one local choice for variants sharing the same code to avoid repeated prompts.
- Distinguish code changes from note edits and filters so routine work stays simple.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Compare [VS Code workspace trust](https://code.visualstudio.com/docs/editing/workspaces/workspace-trust) and [Jupyter output trust](https://jupyter-server.readthedocs.io/en/latest/operators/security.html#the-details-of-trust) against [Space view isolation](../docs/architecture/design.md#view-runtime-and-space-api). Trace reopening, restoration, a changed source, a new machine and declining consent. Keep existing input checks and deletion prompts. Record a recommendation and implications for views and operations.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

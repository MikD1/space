---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore custom commands and keyboard shortcuts

## Summary

Find a way to reuse a frequent action from the toolbar, a context menu, Search Space or a keyboard shortcut. Today custom controls live inside a view.

## Decisions

- Start with one action so the different entry points can be compared.
- Keep commands discoverable and avoid overriding built-in shortcuts silently.
- Preserve user confirmation and undo across entry points.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Sketch one example such as opening a project task list from a folder. Specify availability, naming, conflicts, keyboard access and how to disable an action. Contrast existing [window controls](../docs/architecture/tools.md#window-controls) with custom view actions. Record which entry points merit implementation and which guides would change.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

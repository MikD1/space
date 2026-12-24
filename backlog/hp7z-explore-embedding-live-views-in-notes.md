---
status: dropped  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore embedding live views in notes

## Summary

Show a current list or bookshelf inside a project note without leaving reading mode. Decide how to reference a view while keeping the Markdown useful in another editor.

## Decisions

- Reuse saved settings so the same view can open in its own tab.
- Keep executable code separate from Markdown to preserve the file format.
- A passive read or refresh must leave workspace data unchanged.

## Outcome

Dropped during backlog review. A custom view can display note text alongside live lists while the built-in reader stays unchanged.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Design a reference, plain-text fallback and controls for a [saved view](../docs/product/views.md#saving-a-view). Cover missing or moved views, repeated or recursive embeds, keyboard focus, separate instances, explicit writes and undo. Record a proposal here against the [view isolation rules](../docs/architecture/design.md#view-runtime-and-space-api).

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

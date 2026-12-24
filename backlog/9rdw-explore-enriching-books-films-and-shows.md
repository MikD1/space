---
status: dropped  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore enriching books, films and shows

## Summary

Explore adding a recommendation and finding a cover, a rating and similar works. Compare the result with the local Bookshelf example and a hand-written reading or watch list.

## Decisions

- Keep personal ratings distinct from external scores.
- Match the work before saving details so similarly named titles stay separate.
- Keep the list usable offline when a source becomes unavailable.

## Outcome

Dropped as a standalone feature because a workspace skill and the Bookshelf view can serve as a starting point for this collection.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Use fictional source records to walk through one book and one series. Show provenance, selection between matches, missing art, refresh and undo. Evaluate a workspace skill and a [custom view](../docs/product/views.md) before proposing a service integration. Record what can already be built and the smallest missing capability.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

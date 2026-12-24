---
status: dropped  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Compare visual editing, blocks and live preview

## Summary

Explore editing a formatted note or seeing a live preview while writing. Compare block editing, a visual editor and preview alongside the existing source and reading modes.

## Decisions

- Keep Markdown usable outside Space to preserve ownership.
- Use the same note for each alternative so formatting and interaction costs are visible.
- Preserve raw source access for syntax the visual editor cannot represent.

## Outcome

Dropped from the Space backlog because a custom view can offer an alternative editor or live preview in its own tab.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Try a note with a synchronized heading, links, an image, nested tasks, fenced code and custom formatting. Compare cursor movement, round trips, paste, save conflicts and undo with [the editor](../docs/product/notes.md). Record the smallest useful option, limitations and separate follow-ups for any agreed modes. No editor replacement in this exploration.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore dragging files into Codex prompts

## Summary

Make it easier to reference an existing file by dragging it into Chat or Search Space. Compare this with selecting a note by typing @.

## Decisions

- Show the chosen source before sending so a mistaken drop can be removed.
- Keep references separate from the act of moving or copying a file.
- Handle namesakes explicitly so Codex receives the intended path.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Describe drops from Files into both [request fields](../docs/product/codex.md#context-at-send-time). Decide supported file types and behavior for external drops, duplicates and a source renamed or removed before send. Record the interaction, context rules and keyboard alternative here. Sending remains explicit.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

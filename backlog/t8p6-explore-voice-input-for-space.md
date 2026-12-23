---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore voice input for Space

## Summary

Assess built-in dictation for a note or request when typing is inconvenient. Compare it with the existing ability to use text from external dictation.

## Decisions

- Keep recording deliberate so people know when the microphone is active.
- Let the user correct text before it becomes a request.
- Keep local writing available without a microphone or account.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Trace start, stop, cancel and correction in a note, Chat and [Search Space](../docs/product/search.md). Compare local and remote recognition, language choice, permissions, offline failure and audio retention. Record a recommendation and privacy disclosures here. No live transcription service is needed for the design.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

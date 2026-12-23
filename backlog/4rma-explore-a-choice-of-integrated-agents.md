---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore a choice of integrated agents

## Summary

Explore choosing an assistant for a conversation or one-off request. Identify what would need to stay consistent if Space supported another agent alongside Codex.

## Decisions

- Keep notes and transcripts owned by the workspace so switching providers preserves the user’s work.
- Show which agent receives each request and what access it needs.
- Keep deletion decisions and the history of edits under Space control.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Compare a new conversation, continuing an existing thread and retry after failure against [Codex integration](../docs/architecture/design.md#codex-integration). Document capability gaps, account and context boundaries, tool compatibility and what happens when an agent is unavailable. Use a hypothetical second provider and no live account. Record the recommendation here.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

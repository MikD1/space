---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Evaluate file and folder permissions for Codex

## Summary

Explore keeping some personal material private while using Codex in the same workspace. Compare file and folder rules with using separate workspaces today.

## Decisions

- Consider reads as well as writes because names, snippets and links can disclose content.
- Apply the same decision across tools and analysis scripts to avoid inconsistent access.
- Keep the user in control of permission changes.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Map [current access](../docs/architecture/tools.md#isolation) across prompts, search, attachments, links, history, custom views and scripts. Use synthetic examples to define inheritance, moves, revocation during a run and what partial results tell the user. Record feasibility, limitations and affected guidance. No permission changes in this assessment.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

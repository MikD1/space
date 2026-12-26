---
status: todo  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-27
---
# Read GitHub through the Codex MCP connection

## Summary

Use the GitHub connection already configured for Codex to read repositories on demand from Chat and Search Space. Ask for a project description and dated milestones with links to the commits, then review and undo the note edit in Space.

## Decisions

- Connect once for all workspaces under one Linux account. Space has no token form or separate credential store.
- Share the official read-only GitHub connection. Keep other personal tools and settings isolated.
- Let the agent inspect any files and changes the connection permits. Keep GitHub unchanged.
- Read on demand. Leave other sources, synchronization and external writes for later.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

<!-- Design, acceptance criteria, edge cases, docs impact, out of scope, links to mockups. -->

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Evaluate access for external agents

## Summary

Consider how an independently started agent, including a separate Codex session, could request Space actions with the same review and undo as an integrated agent.

## Decisions

- Treat access as a user decision limited to a particular workspace.
- Keep edits attributable and reversible even when the external client disconnects.
- Preserve the user’s exclusive authority to confirm a deletion.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Compare a narrow integration with the existing [private tools](../docs/architecture/tools.md). Specify authorization, revocation, stale sessions, visible results, deletion prompts, retries and the limits of control over a client with independent file access. Record trade-offs and operational requirements. Do not expose a public endpoint or change permissions in this study.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

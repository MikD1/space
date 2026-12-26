---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Handle undo limits for large files and changed Git exclusions

## Summary

Make recovery reliable for manual deletions and existing history when a file exceeds the 256 MiB Git output limit or a previously tracked path matches a new Git ignore rule. Both can prevent **Undo** from restoring a committed file. [Agent deletions](zxd4-apply-agent-deletions-without-a.md) check these limits before removing files.

Test large files and changed exclusions in disposable workspaces. Keep resource use bounded, respect ignore rules and explain how to recover from an existing commit when Space cannot do it safely.

## Decisions

<!-- After brainstorming: 3–7 bullets, what was chosen and why. Plain language, no code. -->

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

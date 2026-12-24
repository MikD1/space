---
status: dropped  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-22
---
# Evaluate native Codex sandboxing for Space

## Summary

Assess whether the user-installed Codex CLI can replace either or both Linux bubblewrap sandboxes that Space manages for the App Server and for `run_script`. Check whether native read-only commands could simplify installation and improve portability.

Evaluate each sandbox separately against the [agent access rules](../docs/architecture/design.md#agent-file-access). Scripts must have no network or credential access and no direct writes to the workspace. All agent edits must go through Space so deletion confirmation, history and undo still work. Recommend what to keep or replace and identify any unverified platforms. Leave implementation for a separate decision and keep the browser sandbox for custom views unchanged.

## Decisions

<!-- After brainstorming: 3–7 bullets, what was chosen and why. Plain language, no code. -->

## Outcome

Dropped because the current bubblewrap isolation meets the needs of the supported Linux VM.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

<!-- Design, acceptance criteria, edge cases, docs impact, out of scope, links to mockups. -->

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

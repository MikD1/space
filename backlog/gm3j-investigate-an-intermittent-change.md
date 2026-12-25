---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Investigate an intermittent Change history timeout after group redo

## Summary

One browser test timed out opening the five-change group in **Change history** after a selective undo, group undo, reload and redo. Four isolated runs passed. Check whether a person can encounter the same delay and whether the history command or the test needs a fix.

## Decisions

<!-- After brainstorming: 3–7 bullets, what was chosen and why. Plain language, no code. -->

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

During 5dcd validation, [the offline Inbox journey](../test/release-work.test.ts#L118) passed its assertions in the Chat card, then waited 12 seconds for the group button after `openChangeHistory` at line 145. Capture the window revision, history scope and visible error on failure. Distinguish delayed rendering from a rejected command before changing the test. Keep the existing checks for four applied changes and one undone change.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

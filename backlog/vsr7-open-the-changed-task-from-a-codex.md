---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Open the changed task from a Codex notification

## Summary

After asking Codex to complete “Choose a faucet”, see which task changed and jump straight to its line. Today the notification shows the operation and file. Expanding it reveals the changed text and opens the note without locating the checkbox.

## Decisions

- Describe the committed change so the label remains accurate even if the answer is interrupted.
- Keep the active tab in place until the user chooses the task.
- Fall back to the recorded change if a later edit makes the target ambiguous.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Compare the [one-off task example](../docs/product/mockup.html#action) with [notification cards](../client/assignment.tsx) and [file details](../client/history.tsx). Add a task-specific summary and source jump for an identifiable task edit. Test completion, two identical tasks, subsequent edits, moves, deletion and reload. Verify the correct line is highlighted or a safe fallback is offered, Back works and the same undo and redo controls remain available. Update the history and Codex guides. No change to one-off transcript retention.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->

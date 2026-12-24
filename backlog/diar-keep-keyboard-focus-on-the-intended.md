---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-24
---
# Keep keyboard focus on the intended move destination in Files

## Summary

In one browser test, pressing Arrow Down after reopening **Move to** focused **Delete note** instead of **Workspace root**. The test stopped before activating the command. Check whether a keyboard user can encounter the same behavior and make navigation reliable. Preserve the deletion confirmation.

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

During the 2jqs checks, `test/files-visual.test.ts` failed at line 49 once in the full suite. Five isolated runs passed. Reproduce the sequence with Shift+F10, F2, Escape, Shift+F10, two Enter presses on Move to, then Arrow Down. Check menu expansion, rendering and focus before changing the test.

The eyqi checks also reproduced a failure earlier in this sequence at line 46, in the full suite and the second isolated run. After the first Enter on **Move to**, **Workspace root** was still visible. Check whether hover changes the expansion state while Playwright focuses the button.

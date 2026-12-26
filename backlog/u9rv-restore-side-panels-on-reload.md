---
status: todo
priority: p2
created: 2026-12-26
---
# Restore side panels on reload

## Summary

Remember whether Files and Chat are open and how wide the user set them. Restore both when the user reloads Space so they can resume work without arranging the window again.

## Decisions

- Remember the panels with the local tabs for each workspace copy. Keep the choices out of Git and Change history.
- Remember a hidden panel’s chosen width. Resetting the divider restores automatic sizing.
- Keep panels that cover a narrow window separate from those beside the document. Opening a workspace on a phone should not cover the document just because Chat was open on a desktop.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Restore Files and Chat visibility and preferred widths after a page reload or service restart, including with zero tabs. Preserve defaults without saved choices. Accommodate narrower windows without losing preferred widths. Remember the active overlay separately and clear it on dismissal or foreground navigation. Keep existing panel controls, keyboard behavior and window commands working.

Extend the local tab snapshot compatibly. A panel-only action must not rewrite a different window’s tab selection or lose a pending move. Tab saves must preserve panel choices. Ignore invalid stored panel settings without losing valid tabs. Do not restore conversations, unsent input or arbitrary named layouts.

## Plan

- [x] Save panel changes with the local tab snapshot and test compatibility and moves.
- [ ] Restore and save panel choices in the browser, including resizing and narrow windows.
- [ ] Exercise reloads in Chromium and adapt journeys that expect Chat to start closed.
- [x] Align product, data model, technical design and operations guides.
- [ ] Run project checks, review independently and resolve findings.

## Log

- Reuse the local tab file to inherit workspace isolation, atomic writes and Git exclusions. A full folder copy carries panel choices to another device. A clone starts with defaults.
- Save changes to individual fields so another window can still navigate without replacing unrelated preferences. The last writer to a given field wins.

---
status: todo
priority: p2
created: 2026-12-26
---
# Restore side panels on reload

## Summary

Remember whether Files and Chat are open and how wide the user set them. Restore both when the user reloads Space so they can resume work without arranging the window again.

## Decisions

- Keep panel preferences in the browser, separately for each workspace. Different browsers can use different layouts for the same folder.
- Remember a hidden panel’s chosen width. Resetting the divider restores automatic sizing.
- Keep panels that cover a narrow window separate from those beside the document. Opening a workspace on a phone should not cover the document just because Chat was open on a desktop.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Restore Files and Chat visibility and preferred widths in the same browser profile at the same address after a page reload or service restart, including with zero tabs. Preserve defaults without saved choices. Accommodate narrower windows without losing preferred widths. Remember the active overlay separately and clear it on dismissal or foreground navigation. Keep existing panel controls, keyboard behavior and window commands working.

Use browser storage keyed by the workspace identity. Leave the service API and tab file unchanged. Handle malformed values or blocked storage without interrupting navigation. A change to one panel should preserve unrelated settings saved from another browser window. Do not restore conversations, unsent input or arbitrary named layouts.

## Plan

- [x] Keep panel preferences in browser storage and leave the tab snapshot unchanged.
- [x] Restore and save panel choices in the browser, including resizing and narrow windows.
- [x] Exercise reloads in Chromium and adapt journeys that expect Chat to start closed.
- [x] Align product, data model, technical design and operations guides.
- [ ] Run project checks, review independently and resolve findings.

## Log

- The developer chose browser storage. Use the existing workspace root identifier under the current origin. Moving the workspace, changing ports or clearing site data starts with defaults.
- Merge changed fields on each toggle, keyboard resize, reset or completed drag. Already open windows retain their live state.
- Give the last resized panel priority when the window is too narrow for both chosen widths. The other panel can shrink to its minimum and expand again when space allows.
- Keep the waiting indicator on Chat history when the panel reopens without a conversation. This preserves access to unfinished work without selecting a conversation on behalf of the user.

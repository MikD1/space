---
status: done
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

[Files and Chat](../docs/product/workspace.md#interface-guidelines) reopen at their preferred widths in the same browser profile and workspace. Narrow windows remember the overlaid panel separately. Clearing site data resets preferences. The server API and tab file are unchanged.

All 307 tests, the build and the backlog check passed. Independent review confirmed the fixes. No follow-up tasks remain.

---

# Agent notes

## Spec

Restore Files and Chat visibility and preferred widths in the same browser profile at the same address after a page reload or service restart, including with zero tabs. Preserve defaults without saved choices. Accommodate narrower windows without losing preferred widths. Remember the active overlay separately and clear it on dismissal or foreground navigation. Keep existing panel controls, keyboard behavior and window commands working.

Use browser storage keyed by the workspace identity. Leave the service API and tab file unchanged. Handle malformed values or blocked storage without interrupting navigation. A change to one panel should preserve unrelated settings saved from another browser window. Do not restore conversations, unsent input or arbitrary named layouts.

## Plan

- [x] Keep panel preferences in browser storage and leave the tab snapshot unchanged.
- [x] Restore and save panel choices in the browser, including resizing and narrow windows.
- [x] Exercise reloads in Chromium and adapt journeys that expect Chat to start closed.
- [x] Align product, data model, technical design and operations guides.
- [x] Run project checks, review independently and resolve findings.

## Log

- The developer chose browser storage. Use the existing workspace root identifier under the current origin. Moving the workspace, changing ports or clearing site data starts with defaults.
- Merge changed fields on each toggle, keyboard resize, reset or completed drag. Already open windows retain their live state.
- Give the last resized panel priority when the window is too narrow for both chosen widths. The other panel can shrink to its minimum and expand again when space allows.
- Keep the waiting indicator on Chat history when the panel reopens without a conversation. This preserves access to unfinished work without selecting a conversation on behalf of the user.
- Apply saved choices after the service identifies the workspace and before drawing the panels. The first snapshot can arrive later. Skip preference writes if the browser blocks storage.
- Independent review found that switching tabs by command could leave the document behind an overlay. Dismiss it on foreground navigation. Verified activation and reload at 390 px.
- Independent review reproduced a document pushed offscreen by two corrupt 30-million-pixel widths. Limit stored widths to 65,535 px and test the fallback. The reviewer confirmed the fix.
- A repeat run caught the workspace heading before New note was available. Show the start page after restoration. A delayed snapshot check confirmed that panels appear with the correct choices and that an early toggle survives reload.
- Manual checks used disposable workspaces. Chromium and the installed Playwright WebKit build restored the overlay and merged changes from two windows. No authenticated model calls were made.

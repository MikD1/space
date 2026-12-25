---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Open the start page in a new tab

## Summary

Make the plus beside the tabs open the [start page](yfwr-simplify-the-toolbar-and-reveal-the/new-tab.png) immediately. People can choose to create a note or open an existing one while keeping the previous document in its own tab.

## Decisions

- Each click on the tab plus opens and selects a blank New tab, even when the workspace has no notes.
- Reuse the start page shown after closing every tab. Show the workspace name, New note and Open note.
- Open the picker only after choosing Open note. Disable that choice when no note is available.
- Create or open the first document in the blank tab. Canceling leaves that tab available. Earlier tabs keep their place and contents.
- Closing the last tab still leaves the start page with zero tabs.

## Outcome

The plus opens a [blank tab](../docs/product/workspace.md#tabs-and-navigation) with New note and Open note. The first document takes its place. Order and selection survive a restart, including multiple blank tabs. Closing every tab leaves the same start page with zero tabs.

When naming starts on a blank tab, Space returns to it after a tab switch. If that tab has been closed or filled, Space opens the note separately. A blank tab supplies no document to Codex. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement [Open a tab](yfwr-simplify-the-toolbar-and-reveal-the/product.md#open-a-tab) in the [interactive sketch](yfwr-simplify-the-toolbar-and-reveal-the/mockup.html). Independent of [the toolbar layout](mu22-distinguish-chat-tab-and-history.md) and [file navigation](yfwr-simplify-the-toolbar-and-reveal-the.md).

- Share the welcome surface in [the client](../client/main.tsx) between zero tabs and an active blank tab. The plus has the accessible name **New tab** and opens no dialog. A blank tab has its own identity, label and close control. Show no note path, editor, stale file selection or view actions while it is active.
- In [navigation](../client/window.ts), honor the outgoing document's normal save and conflict handling. Create no note or history entry just for a blank tab. **New note** uses the existing root naming flow and opens the new note for editing. **Open note** uses the picker and opens the chosen note for reading. A normal selection from Files or Search Space also fills the active blank tab. Replace the placeholder on first navigation. Keep explicit new-tab and background navigation separate.
- Apply the [tab restoration rules](../docs/architecture/design.md#restoring-tabs). Distinguish a blank tab from an empty list and from any workspace path, including a note named New tab. Use a reserved target alongside history and views in [local snapshots](../server/tabs.ts). Restore order and selection, including multiple blank tabs. Expose a distinct blank state and equivalent action through the revision-checked window controls. Never treat a blank tab as a file, quoted source or pinned note.
- Cover repeated plus clicks, zero notes, the last tab closing, cancellation and errors, opening and creating in the same slot, keyboard selection, narrow overflow, reorder, reload and existing snapshots. Retain prior tab state, Back and Forward after first navigation, and explicit Open in new tab actions. Verify with disposable workspaces and deterministic agent substitutes.
- Update [workspace navigation](../docs/product/workspace.md#tabs-and-navigation), [technical design](../docs/architecture/design.md#tabs-and-navigation), [data model](../docs/architecture/data-model.md), [window controls](../docs/architecture/tools.md#window-controls) and related guidance where affected. No new note template, search redesign, global browser shortcut, operations change or historical prototype edits.

## Plan

- [x] Open the shared start page in a real tab and replace it on first navigation.
- [x] Restore blank tabs and add a corresponding window command.
- [x] Test navigation, recovery and agent access and update the documentation.
- [x] Run project checks, review independently and resolve findings.

## Log

- Use the reserved blank target in local snapshots and :blank in window state. This keeps empty tabs distinct from an empty list and any real Markdown path. Earlier Space versions may skip these tabs.
- Replace the placeholder on first navigation. Back stops at the first document. Enable the plus after session restoration to preserve saved order on startup.
- Review found that switching tabs during naming could replace an unrelated document. Remember the starting blank tab. If the user closes or fills it, create a separate tab for the note.
- Classify persisted files by their Markdown suffix. A Linux folder named `:blank` can now move without taking a placeholder with it. Refuse non-note pin commands even before a conversation has been saved.
- Independent review and browser recheck completed. `bk check && npm test && npm run build` passed with 283 tests in the combined branch. Checks used disposable workspaces and deterministic model substitutes. No authenticated model calls.

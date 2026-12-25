---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Simplify the Files toolbar and reveal the active note

## Summary

Make it easy to create a note or folder and see where an open note lives. After following a link, a reader should see the note in Files without searching through closed folders.

Try the [interactive sketch](yfwr-simplify-the-toolbar-and-reveal-the/mockup.html). Collapse the tree in Kyoto, follow Rail passes and go back.

## Decisions

- Put a pen and a folder with a plus at the top of Files. Each starts an item at the workspace root in one click. Use the existing folder actions for nested items.
- Use one pair of chevrons to collapse or expand the entire tree. Show the next action on the button.
- Always reveal the active note. Open its parent folders, bring the row into view and highlight it without moving keyboard focus to Files.
- Respect a manual collapse until the next navigation into that branch. Keep other folders as the user left them.
- Keep hidden panels closed. Show the active note when the user next opens Files after navigating.

## Outcome

The [Files toolbar](../docs/product/workspace.md#file-browser) now creates root notes and folders and expands or collapses the entire tree. Navigation reveals the active note by full path, even after a reload. A hidden panel stays hidden until reopened.

The tree toggle keeps keyboard focus and the insertion point in the editor. It stays disabled while an item is being named. Folder expansion belongs to the current window. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement [creation and tree navigation](yfwr-simplify-the-toolbar-and-reveal-the/product.md#create-a-note-or-folder). See the [tree example](yfwr-simplify-the-toolbar-and-reveal-the/files.png) and the [Obsidian File explorer reference](https://obsidian.md/help/plugins/file-explorer). The [header changes](mu22-distinguish-chat-tab-and-history.md) and [new tab](yd4u-open-the-start-page-in-a-new-tab.md) can ship independently.

- In [Files](../client/files.tsx), keep the header controls compact and accessible by keyboard, mouse and touch down to the minimum panel width. Retain the panel toggle, workspace footer, inline name field, error recovery, cancel focus and drag behavior. Give the pen and folder buttons explicit root destinations in their accessible names and tooltips.
- Offer **Collapse all** when any visible folder is open. Clear nested expansion state too. Otherwise offer **Expand all** for every available folder at every depth. Disable it when there are no folders. Respect hidden and protected paths. Neither action changes the open document, writes a file or discards an unfinished name.
- Tie reveal to successful foreground navigation in [the window](../client/window.ts), including note creation, links, search, task sources, tab activation, Back, Forward and restoration. Match the full path, clear stale folder selection, expand just its ancestors and scroll only the tree if needed. Preserve the active editor, passage selection and scroll. Do not reopen branches on save, refresh, a background open or an unrelated render. Respect explicit folder selection until the next note navigation.
- Verify with disposable nested folders, duplicate filenames, an empty workspace, a long tree, a hidden panel, narrow layouts and keyboard input. Cover partial expansion, manual collapse followed by a refresh, then a link to a different branch. Test the interaction with tab navigation and the existing folder command.
- Follow the [window command contract](../docs/architecture/design.md#invariants-for-changes) for expanding and collapsing all folders. Keep the action local to the current window and revision. Update the [workspace guide](../docs/product/workspace.md), [window controls](../docs/architecture/tools.md#window-controls) and design or agent guidance affected by that action. No new preference, permanent folder state, workspace migration or operations change. Keep the historical prototype intact.

## Plan

- [x] Add root creation controls and a single tree control to Files.
- [x] Reveal the active note on navigation and support tree actions in the window API.
- [x] Cover the tree in browser tests and update workspace and agent documentation.
- [x] Run project checks, review independently and resolve findings.

## Log

- Trigger reveal after foreground navigation. Wait for the matching tree row when the file is new, so snapshot timing cannot hide it. Hidden panels stay closed and collapsed branches stay closed across edits.
- Publish the number of remembered folder expansions to advance the window revision on a tree command without transmitting every path. The count includes descendants of closed folders.
- Review found that clicking the tree toggle blurred the editor. Keep pointer focus in the editor and return keyboard focus to the reader when following a link. Preserve an explicit folder selection across history and repeat the reveal on each folder command.
- The release journey now verifies that Travel is already open after following a link. Its old click closed the branch and hid Booking.
- Independent review and browser recheck completed. `bk check && npm test && npm run build` passed with 283 tests in the combined branch. Checks used disposable workspaces and deterministic model substitutes. No authenticated model calls.
